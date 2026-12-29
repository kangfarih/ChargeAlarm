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
                "notifications", "Notifications",
                if (on && quiet) "The Alarms category is off or lowered, so alarms may not show on screen"
                else "Shows alarms with Snooze and Stop",
                on && !quiet,
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
            )
        )
        if (Build.VERSION.SDK_INT >= 34) {
            add(
                Access(
                    "fullscreen", "Full-screen alarms", "Opens the alarm on a locked phone",
                    notifications.canUseFullScreenIntent(),
                    Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app),
                )
            )
        }
        add(
            Access(
                Access.OVERLAY, "Display over other apps", "Shows the effect while you use the phone",
                Settings.canDrawOverlays(context), Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, app),
            )
        )
        // Since Android 12 the app's own page has the choice. The list of all apps hides this one behind a filter.
        val ownPage = Build.VERSION.SDK_INT >= 31
        add(
            Access(
                "battery", "Unrestricted battery use",
                "Keeps the phone from stopping the app" + if (ownPage) ". Choose Battery, then Unrestricted." else "",
                context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName),
                if (ownPage) Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)
                else Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
            )
        )
    }
}
