package com.farih.chargealarm

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build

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

/** What else the phone says about its battery. Phones differ, so anything not reported is left out. */
class BatteryFacts(
    /** Said under the percent, such as "Charging". */
    val status: String,
    /** The few worth showing on Home. */
    val short: List<Pair<String, String>>,
    /** Everything reported, as name and value. */
    val all: List<Pair<String, String>>,
)

fun batteryFacts(context: Context, intent: Intent): BatteryFacts {
    fun number(name: String) = intent.getIntExtra(name, 0)
    val plugged = number(BatteryManager.EXTRA_PLUGGED)
    val state = number(BatteryManager.EXTRA_STATUS)
    val charging = plugged != 0 && state == BatteryManager.BATTERY_STATUS_CHARGING
    val status = when {
        plugged == 0 -> "On battery"
        state == BatteryManager.BATTERY_STATUS_FULL -> "Fully charged"
        state == BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "Plugged in, not charging"
        else -> "Charging"
    }
    val untilFull = if (charging && Build.VERSION.SDK_INT >= 28) {
        val minutes = context.getSystemService(BatteryManager::class.java).computeChargeTimeRemaining() / 60_000
        when {
            minutes <= 0 -> null        // the phone cannot tell
            minutes < 60 -> "$minutes min"
            else -> "${minutes / 60} h ${minutes % 60} min"
        }
    } else null
    // Tenths of a degree. Exactly 0 is what phones without a sensor send.
    val temperature = number(BatteryManager.EXTRA_TEMPERATURE).takeIf { it != 0 }?.let { "%.1f °C".format(it / 10f) }
    val health = when (number(BatteryManager.EXTRA_HEALTH)) {
        BatteryManager.BATTERY_HEALTH_GOOD -> "Good"
        BatteryManager.BATTERY_HEALTH_OVERHEAT -> "Too hot"
        BatteryManager.BATTERY_HEALTH_COLD -> "Too cold"
        BatteryManager.BATTERY_HEALTH_DEAD -> "Dead"
        BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE -> "Voltage too high"
        BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE -> "Failing"
        else -> null
    }
    val cycles = if (Build.VERSION.SDK_INT >= 34) number(BatteryManager.EXTRA_CYCLE_COUNT).takeIf { it > 0 } else null
    val charger = when (plugged) {
        BatteryManager.BATTERY_PLUGGED_AC -> "Wall charger"
        BatteryManager.BATTERY_PLUGGED_USB -> "USB"
        BatteryManager.BATTERY_PLUGGED_WIRELESS -> "Wireless"
        8 -> "Dock"         // BATTERY_PLUGGED_DOCK, Android 13+
        else -> null
    }
    // Millivolts. Some phones send another unit; leave out what cannot be a phone battery.
    val voltage = number(BatteryManager.EXTRA_VOLTAGE).takeIf { it in 2_000..20_000 }?.let { "%.2f V".format(it / 1000f) }
    val technology = intent.getStringExtra(BatteryManager.EXTRA_TECHNOLOGY)?.takeIf { it.isNotBlank() }
    return BatteryFacts(
        status,
        listOfNotNull(
            untilFull?.let { it to "Until full" }, temperature?.let { it to "Temperature" },
            health?.let { it to "Health" }, cycles?.let { "$it" to "Cycles" },
        ),
        listOf(
            "Status" to status, "Time until full" to untilFull, "Charger" to charger, "Temperature" to temperature,
            "Health" to health, "Charge cycles" to cycles?.toString(), "Voltage" to voltage, "Type" to technology,
        ).mapNotNull { (name, value) -> value?.let { name to it } },
    )
}
