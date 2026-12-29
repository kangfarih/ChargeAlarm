package com.farih.chargealarm

import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color

/** The full-screen alarm, shown over the lock screen. */
class AlarmActivity : ComponentActivity() {
    private lateinit var store: Store
    private var shown by mutableStateOf<Active?>(null)

    // Kept in a field: SharedPreferences holds listeners only weakly.
    private val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ ->
        if (shown != null && store.runtime.active == null) finish()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        store = Store(this)
        store.prefs.registerOnSharedPreferenceChangeListener(listener)
        setContent { shown?.let { Screen(it) } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        shown = store.runtime.active ?: return finish()
        // It opened on a phone that was locked or off, so alarms work there.
        if (intent.getBooleanExtra(BY_ITSELF, false)) store.endLockTest(LockTest.PASSED)
        AlarmOverlay.screenShowing = true
        AlarmOverlay.hide()
    }

    override fun onPause() {
        AlarmOverlay.screenShowing = false
        super.onPause()
    }

    override fun onDestroy() {
        store.prefs.unregisterOnSharedPreferenceChangeListener(listener)
        super.onDestroy()
    }

    companion object {
        /** Set when the phone opened the screen, not a tap on the notification. */
        const val BY_ITSELF = "byItself"
    }

    @androidx.compose.runtime.Composable
    private fun Screen(active: Active) {
        val settings = store.settings
        AlarmFace(
            settings.ringing(active), active.kind, active.percent, snoozeMinutes = settings.snoozeMinutes,
            onSnooze = { MonitorService.start(this, MonitorService.SNOOZE) },
            onStop = { MonitorService.start(this, MonitorService.STOP) },
        )
    }
}
