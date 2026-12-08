package com.farih.chargealarm

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager

data class BatteryState(val percent: Int, val pluggedIn: Boolean) {
    val summary get() = "$percent%, " + if (pluggedIn) "charging" else "on battery"
}

fun batteryState(intent: Intent): BatteryState? {
    val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
    val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
    if (level < 0 || scale <= 0) return null
    return BatteryState(level * 100 / scale, intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0)
}

/** The latest reading; Android keeps the last battery broadcast available. */
fun currentBattery(context: Context): BatteryState? =
    context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))?.let(::batteryState)
