package com.farih.chargealarm

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay

/** How the test on a locked phone went, the last time. */
enum class LockTest {
    NEW, SKIPPED,
    /** The alarm opened by itself. A real alarm that does so counts too. */
    PASSED,
    /** The phone never opened the alarm. */
    MISSED,
    /** The phone was in use, so nothing rang. */
    IN_USE;

    /** True when there is nothing left to say about it on Home. */
    val settled get() = this == PASSED || this == SKIPPED

    companion object {
        const val WAIT_MS = 10_000L
        /** How long the phone has to open the alarm. */
        const val OPENS_IN_MS = 5_000L

        /** The alert to test with: one that opens a screen. Null when neither does. */
        fun kind(settings: AppSettings) =
            AlertKind.entries.firstOrNull { settings[it].enabled && settings[it].fullScreen }

        /** True when not even the service ended it, because the phone stopped the app. */
        fun overdue(at: Long, now: Long) = at > 0 && now > at + OPENS_IN_MS + 2_000
    }
}

/** The test as a screen sees it, kept up to date while it is showing. */
class LockTestState(private val context: Context, private val store: Store) {
    var result by mutableStateOf(store.lockTest)
        private set
    private var at by mutableLongStateOf(store.lockTestAt)
    private var now by mutableLongStateOf(System.currentTimeMillis())

    val waiting get() = at > 0
    val secondsLeft get() = ((at - now + 999) / 1000).coerceIn(0, LockTest.WAIT_MS / 1000).toInt()

    fun start() = MonitorService.testLocked(context, store)
    fun cancel() { store.lockTestAt = 0 }
    fun skip() { store.lockTest = LockTest.SKIPPED }

    fun read() {
        now = System.currentTimeMillis()
        if (LockTest.overdue(store.lockTestAt, now)) store.endLockTest(LockTest.MISSED)
        result = store.lockTest
        at = store.lockTestAt
    }
}

@Composable
fun rememberLockTest(context: Context, store: Store, resumes: Int): LockTestState {
    val state = remember { LockTestState(context, store) }
    DisposableEffect(state) {
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> state.read() }
        store.prefs.registerOnSharedPreferenceChangeListener(listener)
        onDispose { store.prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    LaunchedEffect(state.waiting, resumes) {
        state.read()
        while (state.waiting) {
            delay(200)
            state.read()
        }
    }
    return state
}
