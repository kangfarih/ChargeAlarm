package com.farih.chargealarm

enum class AlertKind(val levels: IntRange) {
    FULL(50..100), LOW(5..50);

    val label get() = if (this == FULL) "Charged" else "Low battery"
    val stopTitle get() = if (this == FULL) "Stop until unplugged" else "Stop until plugged in"

    /** True when the battery is in the state this alert warns about. */
    fun matches(battery: BatteryState, level: Int) =
        if (this == FULL) battery.pluggedIn && battery.percent >= level
        else !battery.pluggedIn && battery.percent <= level

    /** True when the charger changed in a way that ends "snooze" and "stop". */
    fun isResetBy(battery: BatteryState) = if (this == FULL) !battery.pluggedIn else battery.pluggedIn
}

/** Groups of settings that both alerts share unless set separately. */
enum class Section(val title: String) { WHEN("When it alerts"), TEXT("Text"), LOOK("Look"), SOUND("Sound") }

data class AlertConfig(
    val enabled: Boolean = true,
    val level: Int,
    val fullScreen: Boolean = true,
    val playSound: Boolean = true,
    val repeatMinutes: Int = 5,          // 0 means ring once only
    val title: String,
    val message: String,
    val color: Long,
    val effect: ScreenEffect? = null,    // the chosen one, kept while effects are off
    val effectOn: Boolean = true,        // off means a plain colour screen
    val speed: Float = 1f,               // how fast the effect moves, 1 is normal
    val intensity: Float = 1f,           // how strong the effect is, 1 is full
    val tuning: Tuning = Tuning(),       // the effect's own controls and detail level, for [effect]
    val soundUri: String? = null,        // null means the phone's default alarm sound
    val volume: Float = 1f,
    val ringSeconds: Int = 60,           // 1 means play one time
) {
    /** The effect to show, or null for a plain colour screen. */
    val playing get() = effect.takeIf { effectOn }
    val hasOutput get() = fullScreen || playSound

    fun filled(text: String, percent: Int) =
        text.replace("{percent}", percent.toString()).replace("{level}", level.toString())

    /** This alert with one group of settings taken from another. */
    fun adopt(section: Section, from: AlertConfig) = when (section) {
        Section.WHEN -> copy(fullScreen = from.fullScreen, playSound = from.playSound, repeatMinutes = from.repeatMinutes)
        Section.TEXT -> copy(title = from.title, message = from.message)
        Section.LOOK -> copy(
            color = from.color, effect = from.effect, effectOn = from.effectOn, speed = from.speed, intensity = from.intensity,
            tuning = from.tuning,
        )
        Section.SOUND -> copy(soundUri = from.soundUri, volume = from.volume, ringSeconds = from.ringSeconds)
    }

    companion object {
        val colors = listOf(
            "Green" to 0xFF2E7D32, "Blue" to 0xFF1565C0, "Orange" to 0xFFE65100,
            "Red" to 0xFFC62828, "Purple" to 0xFF6A1B9A, "Graphite" to 0xFF455A64,
        )
        val defaultFull = AlertConfig(
            level = 80, title = "Unplug your charger",
            message = "Battery is at {percent}% (alert set at {level}%).", color = 0xFF2E7D32,
            effect = ScreenEffect.WATER,
        )
        val defaultLow = AlertConfig(
            level = 20, title = "Plug in your charger",
            message = "Battery is low: {percent}% (alert set at {level}%).", color = 0xFFC62828,
            effect = ScreenEffect.DANGER,
        )
    }
}

data class AppSettings(
    val full: AlertConfig = AlertConfig.defaultFull,
    // Fresh start: only the wording and the colour differ between the alerts.
    val low: AlertConfig = AlertConfig.defaultLow,
    val separate: Set<Section> = setOf(Section.TEXT, Section.LOOK),
    val snoozeMinutes: Int = 15,
    val paused: Boolean = false,
) {
    operator fun get(kind: AlertKind) = if (kind == AlertKind.FULL) full else low
    fun with(kind: AlertKind, config: AlertConfig) =
        if (kind == AlertKind.FULL) copy(full = config) else copy(low = config)

    /** Gives an alert this effect, and turns effects on for it. */
    fun withEffect(kind: AlertKind, effect: ScreenEffect?, speed: Float, intensity: Float, tuning: Tuning = Tuning()) =
        withLook(kind, this[kind].copy(effect = effect, effectOn = true, speed = speed, intensity = intensity, tuning = tuning))

    fun withEffectOn(kind: AlertKind, on: Boolean) = withLook(kind, this[kind].copy(effectOn = on))

    /** The other alert follows when the Look section is shared. */
    private fun withLook(kind: AlertKind, config: AlertConfig): AppSettings {
        val next = with(kind, config)
        val other = if (kind == AlertKind.FULL) AlertKind.LOW else AlertKind.FULL
        return if (Section.LOOK in separate) next else next.with(other, next[other].adopt(Section.LOOK, config))
    }

    val showsEffects get() = AlertKind.entries.any { this[it].enabled && this[it].fullScreen && this[it].playing != null }

    /** What an alarm that is ringing should use: the saved alert, with the effect being tried if there is one. */
    fun ringing(active: Active): AlertConfig = this[active.kind].let { saved ->
        val trial = active.trial ?: return saved
        saved.copy(
            effect = trial.effect, effectOn = true, speed = trial.speed, intensity = trial.intensity, tuning = trial.tuning,
            fullScreen = true,
        )
    }
}

/** An effect being tried from its page, not saved to the alert. */
data class Trial(val effect: ScreenEffect?, val speed: Float, val intensity: Float, val tuning: Tuning = Tuning())

data class Active(val kind: AlertKind, val isTest: Boolean, val percent: Int, val trial: Trial? = null)

data class Runtime(
    val snoozedUntil: Map<AlertKind, Long> = emptyMap(),
    val stopped: Set<AlertKind> = emptySet(),
    val active: Active? = null,
)
