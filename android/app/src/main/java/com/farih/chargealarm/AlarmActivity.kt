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
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView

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
        val config = settings[state.kind]
        val color = Color(config.color)
        val shadow = TextStyle(shadow = Shadow(Color(0xB0000000), Offset(0f, 2f), 18f))

        Box(Modifier.fillMaxSize().background(color)) {
            config.effect?.let { effect ->
                key(effect, state) {
                    AndroidView(
                        factory = { EffectView(it, effect, state.kind, state.percent, backdrop = config.color) },
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
            // Keeps the white text readable on bright effects such as Frozen.
            if (config.effect != null) Box(Modifier.fillMaxSize().background(Color(0x40000000)))
            // The rune circle sits behind the text, so dim the middle to keep it readable.
            if (config.effect == ScreenEffect.DARK_MAGIC) {
                Box(
                    Modifier.fillMaxSize()
                        .background(Brush.radialGradient(listOf(Color(0xB0000000), Color.Transparent)))
                )
            }
            Column(
                Modifier.fillMaxSize()
                    .then(if (state.preview) Modifier.clickable { finish() } else Modifier)
                    .safeDrawingPadding().padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Spacer(Modifier.weight(1f))
                Text(
                    "${state.percent}%", color = Color.White, fontSize = 88.sp,
                    fontWeight = FontWeight.Light, style = shadow,
                )
                Text(
                    config.filled(config.title, state.percent), color = Color.White, fontSize = 28.sp,
                    fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, style = shadow,
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    config.filled(config.message, state.percent), color = Color.White, fontSize = 17.sp,
                    textAlign = TextAlign.Center, style = shadow,
                )
                Spacer(Modifier.weight(1f))
                if (state.preview) {
                    Text("Preview. Tap anywhere to close.", color = Color.White, style = shadow)
                } else {
                    Button(
                        onClick = { MonitorService.start(this@AlarmActivity, MonitorService.SNOOZE) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
                        modifier = Modifier.fillMaxWidth().height(60.dp),
                    ) { Text("Snooze ${settings.snoozeMinutes} min", fontSize = 18.sp) }
                    Spacer(Modifier.height(8.dp))
                    TextButton(
                        onClick = { MonitorService.start(this@AlarmActivity, MonitorService.STOP) },
                        colors = ButtonDefaults.textButtonColors(
                            containerColor = Color(0x59000000), contentColor = Color.White,
                        ),
                        modifier = Modifier.fillMaxWidth().height(60.dp),
                    ) { Text(state.kind.stopTitle, fontSize = 17.sp) }
                }
            }
        }
    }

    companion object {
        private const val PREVIEW = "preview"

        fun preview(context: Context, kind: AlertKind) {
            context.startActivity(Intent(context, AlarmActivity::class.java).putExtra(PREVIEW, kind.name))
        }
    }
}
