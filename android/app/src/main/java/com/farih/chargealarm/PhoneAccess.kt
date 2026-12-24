package com.farih.chargealarm

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.only

/** Something the phone lets the app do, or not. */
class Access(
    val id: String,
    val title: String,
    val why: String,
    val allowed: Boolean,
    /** Shown on Home while it is not allowed. Null when alarms work without it. */
    val warning: String?,
    private val page: Intent,
) {
    /** Opens the system page for it. Some phones lack a page; the app's own page is the fallback. */
    fun open(context: Context) {
        runCatching { context.startActivity(page) }.onFailure {
            val app = Uri.parse("package:${context.packageName}")
            runCatching { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)) }
        }
    }

    companion object {
        const val OVERLAY = "overlay"
    }
}

fun phoneAccess(context: Context): List<Access> {
    val app = Uri.parse("package:${context.packageName}")
    val notifications = context.getSystemService(NotificationManager::class.java)
    val on = notifications.areNotificationsEnabled()
    val channel = notifications.getNotificationChannel(Alarm.CHANNEL)
    val quiet = channel != null && channel.importance < NotificationManager.IMPORTANCE_HIGH
    return buildList {
        add(
            Access(
                "notifications", "Notifications", "Shows alarms with Snooze and Stop", on && !quiet,
                if (!on) "Notifications are off, so you will not see alarms or their Snooze and Stop buttons."
                else "The Alarms notification category is off or lowered, so alarms may not show on screen.",
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
            )
        )
        if (Build.VERSION.SDK_INT >= 34) {
            add(
                Access(
                    "fullscreen", "Full-screen alarms", "Opens the alarm on a locked phone",
                    notifications.canUseFullScreenIntent(),
                    "Full-screen alarms are not allowed, so a locked phone only shows a notification.",
                    Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app),
                )
            )
        }
        add(
            Access(
                Access.OVERLAY, "Display over other apps", "Shows the effect while you use the phone",
                Settings.canDrawOverlays(context), null, Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, app),
            )
        )
        add(
            Access(
                "battery", "Unrestricted battery use", "Keeps the phone from stopping the app",
                context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName),
                "Some phones stop background apps. If alarms get missed, set Battery Alarm to unrestricted battery use.",
                Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
            )
        )
    }
}
