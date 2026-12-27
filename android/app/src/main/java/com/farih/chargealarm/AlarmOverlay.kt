package com.farih.chargealarm

import android.app.KeyguardManager
import android.content.Context
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The effect drawn over other apps while the phone is in use, plus a small
 * Snooze / Stop bar. Touches pass through the effect to the app below.
 * A locked or sleeping phone gets AlarmActivity instead.
 */
object AlarmOverlay {
    /** True while the full-screen alarm is open, which shows the effect itself. */
    var screenShowing = false

    private var views = listOf<View>()

    fun show(
        context: Context, kind: AlertKind, percent: Int, effect: ScreenEffect, snoozeMinutes: Int,
        speed: Float = 1f, intensity: Float = 1f, tuning: Tuning = Tuning(),
    ) {
        hide()
        val inUse = context.getSystemService(PowerManager::class.java).isInteractive &&
            !context.getSystemService(KeyguardManager::class.java).isKeyguardLocked
        if (screenShowing || !inUse || !Settings.canDrawOverlays(context)) return

        val app = context.applicationContext
        val windows = app.getSystemService(WindowManager::class.java)
        val layer = EffectView(app, effect, kind, percent, backdrop = null).also {
            it.speed = speed
            it.intensity = intensity
            it.tuning = tuning
        }
        val bar = bar(app, snoozeMinutes)
        runCatching {
            windows.addView(layer, layerParams())
            views = listOf(layer)
            windows.addView(bar, barParams(app))
            views = listOf(layer, bar)
        }.onFailure { Log.w("ChargeAlarm", "Cannot draw over other apps", it) }
        // It stays until Alarm.stop() hides it: Snooze, Stop, or the battery leaving the alert state.
    }

    fun hide() {
        for (view in views) {
            runCatching { view.context.getSystemService(WindowManager::class.java).removeView(view) }
        }
        views = emptyList()
    }

    private fun layerParams() = WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
        PixelFormat.TRANSLUCENT,
    ).apply {
        // Android 12+ only lets touches through windows that are at most this opaque.
        alpha = 0.8f
        if (Build.VERSION.SDK_INT >= 30) {
            fitInsetsTypes = 0
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        }
    }

    private fun barParams(context: Context) = WindowManager.LayoutParams(
        WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
        PixelFormat.TRANSLUCENT,
    ).apply {
        gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
        y = (48 * context.resources.displayMetrics.density).toInt()
    }

    private fun bar(context: Context, snoozeMinutes: Int): View {
        val dp = context.resources.displayMetrics.density
        fun button(text: String, action: String) = TextView(context).apply {
            this.text = text
            textSize = 15f
            setTextColor(-1)
            setPadding((18 * dp).toInt(), (14 * dp).toInt(), (18 * dp).toInt(), (14 * dp).toInt())
            setOnClickListener {
                hide()
                MonitorService.start(context, action)
            }
        }
        return LinearLayout(context).apply {
            background = GradientDrawable().apply {
                setColor(0xF01C1C1E.toInt())
                cornerRadius = 100 * dp
            }
            setPadding((8 * dp).toInt(), 0, (8 * dp).toInt(), 0)
            addView(button("Snooze $snoozeMinutes min", MonitorService.SNOOZE))
            addView(button("Stop", MonitorService.STOP))
        }
    }
}
