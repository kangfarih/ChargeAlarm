package com.farih.chargealarm

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/** Settings and alarm state, saved so they survive the app being killed. */
class Store(context: Context) {
    val prefs: SharedPreferences = context.getSharedPreferences("chargealarm", Context.MODE_PRIVATE)

    init {
        Effects.load(context)
    }

    var settings: AppSettings
        get() {
            val json = prefs.getString("settings", null) ?: return AppSettings()
            return runCatching { decodeSettings(JSONObject(json)) }.getOrDefault(AppSettings())
        }
        set(value) = prefs.edit().putString("settings", encode(value).toString()).apply()

    var theme: ThemeMode
        get() = prefs.getString("theme", null).let { name -> ThemeMode.entries.firstOrNull { it.name == name } } ?: ThemeMode.SYSTEM
        set(value) = prefs.edit().putString("theme", value.name).apply()

    /** What was missing when the setup card on Home was folded, or null while it is open. */
    var setupFolded: Set<String>?
        get() = prefs.getStringSet("setupFolded", null)?.toSet()
        set(value) = prefs.edit().putStringSet("setupFolded", value).apply()

    var lockTest: LockTest
        get() = prefs.getString("lockTest", null).let { name -> LockTest.entries.firstOrNull { it.name == name } } ?: LockTest.NEW
        set(value) = prefs.edit().putString("lockTest", value.name).apply()

    /** When the test on a locked phone rings, or 0 while none is waiting. */
    var lockTestAt: Long
        get() = prefs.getLong("lockTestAt", 0)
        set(value) = prefs.edit().putLong("lockTestAt", value).apply()

    fun endLockTest(result: LockTest) = prefs.edit().putString("lockTest", result.name).putLong("lockTestAt", 0).apply()

    /** Decided the first time only: someone who has used the app before, with all allowed, is not asked to test it. */
    fun startLockTest(context: Context, ready: Boolean): LockTest {
        if (!prefs.contains("lockTest")) {
            val app = context.packageManager.getPackageInfo(context.packageName, 0)
            lockTest = if (ready && app.lastUpdateTime > app.firstInstallTime) LockTest.SKIPPED else LockTest.NEW
        }
        return lockTest
    }

    var runtime: Runtime
        get() {
            val json = prefs.getString("runtime", null) ?: return Runtime()
            return runCatching { decodeRuntime(JSONObject(json)) }.getOrDefault(Runtime())
        }
        set(value) = prefs.edit().putString("runtime", encode(value).toString()).apply()

    private fun encode(c: AlertConfig) = JSONObject()
        .put("enabled", c.enabled).put("level", c.level)
        .put("fullScreen", c.fullScreen).put("playSound", c.playSound).put("repeat", c.repeatMinutes)
        .put("effect", c.effect?.key ?: "").put("effectOn", c.effectOn).put("speed", c.speed.toDouble()).put("intensity", c.intensity.toDouble()).put("tuning", c.tuning.toJson()).put("title", c.title).put("message", c.message).put("color", c.color)
        .put("sound", c.soundUri ?: JSONObject.NULL).put("volume", c.volume.toDouble()).put("ring", c.ringSeconds)

    // Settings saved before effects existed take the default effect of that alert.
    private fun decodeConfig(o: JSONObject, fallback: AlertConfig) = AlertConfig(
        // A download that is no longer here falls back to the alert's default.
        effect = Effects.find(o.optString("effect")) ?: fallback.effect,
        // Before there was a switch, "" meant no effect.
        effectOn = o.optBoolean("effectOn", o.optString("effect", "-").isNotEmpty()),
        speed = o.optDouble("speed", 1.0).toFloat(), intensity = o.optDouble("intensity", 1.0).toFloat(),
        tuning = Tuning.read(o.optJSONObject("tuning")),
        enabled = o.getBoolean("enabled"), level = o.getInt("level"),
        fullScreen = o.getBoolean("fullScreen"), playSound = o.getBoolean("playSound"),
        repeatMinutes = o.getInt("repeat"), title = o.getString("title"), message = o.getString("message"),
        color = o.getLong("color"), soundUri = if (o.isNull("sound")) null else o.getString("sound"),
        volume = o.getDouble("volume").toFloat(), ringSeconds = o.getInt("ring"),
    )

    private fun encode(s: AppSettings) = JSONObject()
        .put("full", encode(s.full)).put("low", encode(s.low))
        .put("separate", JSONArray(s.separate.map { it.name }))
        .put("snooze", s.snoozeMinutes).put("paused", s.paused)

    private fun decodeSettings(o: JSONObject): AppSettings {
        val separate = o.getJSONArray("separate")
        return AppSettings(
            full = decodeConfig(o.getJSONObject("full"), AlertConfig.defaultFull),
            low = decodeConfig(o.getJSONObject("low"), AlertConfig.defaultLow),
            separate = (0 until separate.length()).map { Section.valueOf(separate.getString(it)) }.toSet(),
            snoozeMinutes = o.getInt("snooze"), paused = o.getBoolean("paused"),
        )
    }

    private fun encode(r: Runtime) = JSONObject()
        .put("snoozed", JSONObject().also { o -> r.snoozedUntil.forEach { o.put(it.key.name, it.value) } })
        .put("stopped", JSONArray(r.stopped.map { it.name }))
        .put("active", r.active?.let {
            JSONObject().put("kind", it.kind.name).put("test", it.isTest).put("percent", it.percent)
                .put("trial", it.trial?.let { trial ->
                    JSONObject().put("effect", trial.effect?.key ?: "")
                        .put("speed", trial.speed.toDouble()).put("intensity", trial.intensity.toDouble())
                        .put("tuning", trial.tuning.toJson())
                } ?: JSONObject.NULL)
        } ?: JSONObject.NULL)

    private fun decodeRuntime(o: JSONObject): Runtime {
        val snoozed = o.getJSONObject("snoozed")
        val stopped = o.getJSONArray("stopped")
        val active = o.optJSONObject("active")
        return Runtime(
            snoozedUntil = snoozed.keys().asSequence().associate { AlertKind.valueOf(it) to snoozed.getLong(it) },
            stopped = (0 until stopped.length()).map { AlertKind.valueOf(stopped.getString(it)) }.toSet(),
            active = active?.let {
                Active(
                    AlertKind.valueOf(it.getString("kind")), it.getBoolean("test"), it.getInt("percent"),
                    it.optJSONObject("trial")?.let { trial ->
                        Trial(
                            Effects.find(trial.getString("effect")),
                            trial.getDouble("speed").toFloat(), trial.getDouble("intensity").toFloat(),
                            Tuning.read(trial.optJSONObject("tuning")),
                        )
                    },
                )
            },
        )
    }
}
