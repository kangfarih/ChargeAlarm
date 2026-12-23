package com.farih.chargealarm

import android.content.Context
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

/** The full-screen alarm, shown over the lock screen. Also used to preview an alert's look. */
class AlarmActivity : ComponentActivity() {
    private data class Shown(val kind: AlertKind, val percent: Int, val preview: Boolean)

    private lateinit var store: Store
    private var shown by mutableStateOf<Shown?>(null)

    // Kept in a field: SharedPreferences holds listeners only weakly.
    private val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ ->
        if (shown?.preview == false && store.runtime.active == null) finish()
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
        val preview = intent.getStringExtra(PREVIEW)?.let(AlertKind::valueOf)
        val active = store.runtime.active
        shown = when {
            preview != null -> Shown(preview, store.settings[preview].level, true)
            active != null -> Shown(active.kind, active.percent, false)
            else -> return finish()
        }
        AlarmOverlay.screenShowing = true
        if (preview == null) AlarmOverlay.hide()
    }

    override fun onPause() {
        AlarmOverlay.screenShowing = false
        super.onPause()
    }

    override fun onDestroy() {
        store.prefs.unregisterOnSharedPreferenceChangeListener(listener)
        super.onDestroy()
    }

    @androidx.compose.runtime.Composable
    private fun Screen(state: Shown) {
        val settings = store.settings
        // A preview looks exactly like the alarm; its buttons just close it.
        val snooze = if (state.preview) ({ finish() }) else ({ MonitorService.start(this@AlarmActivity, MonitorService.SNOOZE) })
        val stop = if (state.preview) ({ finish() }) else ({ MonitorService.start(this@AlarmActivity, MonitorService.STOP) })
        AlarmFace(settings[state.kind], state.kind, state.percent, settings.snoozeMinutes, snooze, stop)
    }

    companion object {
        private const val PREVIEW = "preview"

        fun preview(context: Context, kind: AlertKind) {
            context.startActivity(Intent(context, AlarmActivity::class.java).putExtra(PREVIEW, kind.name))
        }
    }
}
