package com.farih.chargealarm

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.neverEqualPolicy
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * A control an effect declares in its shader code, such as a slider. Every value is a list of numbers:
 * one for a slider, a choice or an on/off switch, two for a position, three for a colour.
 */
class EffectControl(
    val name: String,
    val label: String,
    /** float, vec2, color, choice or bool, as the effect's code declares it. */
    val type: String,
    val min: Float = 0f,
    val max: Float = 1f,
    val step: Float = 0.01f,
    val default: List<Float>,
    val options: List<String> = emptyList(),
) {
    val size get() = when (type) { "vec2" -> 2; "color" -> 3; else -> 1 }

    /** A saved value that still fits this control, or the default. */
    fun fit(value: List<Float>?): List<Float> {
        if (value == null || value.size != size) return default
        return when (type) {
            "choice" -> listOf(value[0].toInt().coerceIn(0, (options.size - 1).coerceAtLeast(0)).toFloat())
            "bool" -> listOf(if (value[0] >= 0.5f) 1f else 0f)
            "color" -> value.map { it.coerceIn(0f, 1f) }
            else -> value.map { it.coerceIn(min, max) }
        }
    }

    companion object {
        fun read(o: JSONObject) = EffectControl(
            name = o.getString("name"), label = o.optString("label", o.getString("name")), type = o.getString("type"),
            min = o.optDouble("min", 0.0).toFloat(), max = o.optDouble("max", 1.0).toFloat(),
            step = o.optDouble("step", 0.01).toFloat(),
            default = o.getJSONArray("default").let { a -> (0 until a.length()).map { a.getDouble(it).toFloat() } },
            options = o.optJSONArray("options")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty(),
        ).also { require(it.default.size == it.size && it.type in TYPES) { "control ${it.name} is not one the app knows" } }

        private val TYPES = setOf("float", "vec2", "color", "choice", "bool")
    }
}

/** The detail levels an effect offers, from the lightest. The phone can pick one, or Auto picks for it. */
class DetailLevels(val levels: List<String>, val default: Int) {
    companion object {
        fun read(o: JSONObject) = DetailLevels(
            o.getJSONArray("levels").let { a -> (0 until a.length()).map { a.getString(it) } }, o.getInt("default"),
        ).also { require(it.levels.isNotEmpty()) }
    }
}

/** How someone set up an effect's own controls for an alert. Controls they did not touch keep the author's values. */
data class Tuning(
    /** The values someone changed, by control name. */
    val values: Map<String, List<Float>> = emptyMap(),
    /** A detail level, or [AUTO] to start at the effect's own and go lighter on a slow phone. */
    val detail: Int = AUTO,
) {
    fun with(name: String, value: List<Float>) = copy(values = values + (name to value))

    fun toJson(): JSONObject = JSONObject().put("detail", detail).put(
        "values", JSONObject().also { o -> values.forEach { (k, v) -> o.put(k, JSONArray(v.map(Float::toDouble))) } },
    )

    companion object {
        const val AUTO = -1

        fun read(o: JSONObject?): Tuning {
            if (o == null) return Tuning()
            val values = o.optJSONObject("values")
            return Tuning(
                values = values?.keys()?.asSequence()?.associate { key ->
                    key to values.getJSONArray(key).let { a -> (0 until a.length()).map { a.getDouble(it).toFloat() } }
                }.orEmpty(),
                detail = o.optInt("detail", AUTO),
            )
        }
    }
}

/** One screen effect. Saved settings keep its [key], so two versions of an effect are the same effect. */
class ScreenEffect(
    val key: String,
    /** The function name in the shader code, and the id in the online catalog. */
    val shader: String,
    val title: String,
    /** Which filter on the Effects tab lists it. */
    val category: String = "Other",
    val version: Int = 1,
    val textures: List<String> = emptyList(),
    val mirrorTextures: Boolean = false,
    /** Dim the middle of the alarm screen so text stays readable over a busy effect. */
    val dimCenter: Boolean = false,
    /** The downloaded code, or null for an effect built into the app. */
    val source: File? = null,
    /** The effect's own controls, which the app sets while it plays. Speed and Intensity are not among them. */
    val controls: List<EffectControl> = emptyList(),
    val detail: DetailLevels? = null,
    /** Which kind of code it is: [Effects.ENGINE] has its controls fixed, [Effects.LIVE_ENGINE] lets the app set them. */
    val engine: Int = Effects.LIVE_ENGINE,
    /** The app got it by itself, as one of the default effects. */
    val auto: Boolean = false,
) {
    override fun equals(other: Any?) = other is ScreenEffect && other.key == key
    override fun hashCode() = key.hashCode()

    companion object {
        val WATER get() = builtInEffects.first { it.key == "WATER" }
        val DANGER get() = builtInEffects.first { it.key == "DANGER" }
    }
}

/** The built-in effects together with the ones downloaded to this phone. */
object Effects {
    /** The version of the shared shader code. A download made for another one is not used. */
    const val ENGINE = 1
    /** The same shared code, with the effect's own controls left for the app to set while it plays. */
    const val LIVE_ENGINE = 2
    val engines = setOf(ENGINE, LIVE_ENGINE)
    /** In the folder of a download: the version before it, and the mark of one the app got by itself. */
    const val PREVIOUS = "previous"
    const val AUTO = "auto"
    private var loaded = false
    // Compose redraws the lists when a download changes this.
    // Effects are equal by key, so a new version of one would otherwise look like no change at all.
    private var downloaded by mutableStateOf<List<ScreenEffect>>(emptyList(), neverEqualPolicy())

    fun folder(context: Context) = File(context.filesDir, "effects")

    fun load(context: Context) {
        if (!loaded) reload(context)
    }

    @Synchronized
    fun reload(context: Context) {
        repair(folder(context))
        val assets = context.assets.list("").orEmpty().toSet()
        downloaded = folder(context).listFiles().orEmpty()
            .filter { it.isDirectory && !it.name.startsWith(".") }
            .sortedBy { it.name }
            .mapNotNull(::read)
            // A later version of the app may no longer carry a texture an old download needs.
            .filter { assets.containsAll(it.textures) }
        loaded = true
    }

    /** Puts back an effect whose replacing stopped halfway, for example because the phone switched off. */
    private fun repair(folder: File) {
        val old = File(folder, ".old")
        val id = runCatching { JSONObject(File(old, "entry.json").readText()).getString("id") }.getOrNull() ?: return
        val home = File(folder, id)
        if (!home.exists()) old.renameTo(home)
    }

    /** The version an update replaced, for when the new one does not run on this phone. */
    fun before(effect: ScreenEffect): ScreenEffect? = effect.source?.resolveSibling(PREVIOUS)?.let(::read)

    private fun read(dir: File): ScreenEffect? = runCatching {
        val o = JSONObject(File(dir, "entry.json").readText())
        val engine = o.getInt("engine")
        if (engine !in engines) return null
        val textures = o.getJSONArray("textures").let { list -> (0 until list.length()).map { list.getJSONObject(it) } }
        val source = File(dir, "effect.glsl").takeIf { it.isFile } ?: return null
        ScreenEffect(
            key = o.getString("id"), shader = o.getString("id"), title = o.getString("title"),
            category = o.getString("category"), version = o.getInt("version"),
            textures = textures.map { it.getString("file") }, mirrorTextures = textures.any { it.getString("wrap") == "mirror" },
            dimCenter = o.getBoolean("dimCenter"), source = source,
            // Version 1 code has its controls fixed in it, so there is nothing to set.
            controls = if (engine == LIVE_ENGINE) o.optJSONArray("params")?.let { a ->
                (0 until a.length()).map { EffectControl.read(a.getJSONObject(it)) }
            }.orEmpty() else emptyList(),
            detail = if (engine == LIVE_ENGINE) o.optJSONObject("detail")?.let(DetailLevels::read) else null,
            engine = engine, auto = File(dir, AUTO).exists(),
        )
    }.getOrNull()

    val all: List<ScreenEffect>
        get() {
            val updates = downloaded.associateBy { it.shader }
            val builtIn = builtInEffects.map { old ->
                val new = updates[old.shader]
                if (new == null || new.version <= old.version) old
                // The update takes over the built-in's key, so alerts that use it get the new one.
                else ScreenEffect(
                    old.key, old.shader, new.title, new.category, new.version,
                    new.textures, new.mirrorTextures, new.dimCenter, new.source, new.controls, new.detail, new.engine,
                )
            }
            val names = builtInEffects.map { it.shader }.toSet()
            return builtIn + downloaded.filter { it.shader !in names }
        }

    // The second match is for an alert saved with a download that a later app version builds in.
    fun find(key: String) = all.let { list -> list.firstOrNull { it.key == key } ?: list.firstOrNull { it.shader == key } }
}
