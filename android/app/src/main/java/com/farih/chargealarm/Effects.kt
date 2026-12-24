package com.farih.chargealarm

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.neverEqualPolicy
import androidx.compose.runtime.setValue
import org.json.JSONObject
import java.io.File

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
        val assets = context.assets.list("").orEmpty().toSet()
        downloaded = folder(context).listFiles().orEmpty()
            .filter { it.isDirectory && !it.name.startsWith(".") }
            .sortedBy { it.name }
            .mapNotNull(::read)
            // A later version of the app may no longer carry a texture an old download needs.
            .filter { assets.containsAll(it.textures) }
        loaded = true
    }

    private fun read(dir: File): ScreenEffect? = runCatching {
        val o = JSONObject(File(dir, "entry.json").readText())
        if (o.getInt("engine") != ENGINE) return null
        val textures = o.getJSONArray("textures").let { list -> (0 until list.length()).map { list.getJSONObject(it) } }
        val source = File(dir, "effect.glsl").takeIf { it.isFile } ?: return null
        ScreenEffect(
            key = o.getString("id"), shader = o.getString("id"), title = o.getString("title"),
            category = o.getString("category"), version = o.getInt("version"),
            textures = textures.map { it.getString("file") }, mirrorTextures = textures.any { it.getString("wrap") == "mirror" },
            dimCenter = o.getBoolean("dimCenter"), source = source,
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
                    new.textures, new.mirrorTextures, new.dimCenter, new.source,
                )
            }
            val names = builtInEffects.map { it.shader }.toSet()
            return builtIn + downloaded.filter { it.shader !in names }
        }

    // The second match is for an alert saved with a download that a later app version builds in.
    fun find(key: String) = all.let { list -> list.firstOrNull { it.key == key } ?: list.firstOrNull { it.shader == key } }
}
