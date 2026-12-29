package com.farih.chargealarm

import android.content.Context
import android.util.Base64
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.sync.Mutex
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

/** One published effect, as the signed catalog lists it. */
class CatalogEntry(val json: JSONObject) {
    val id: String = json.getString("id")
    val version: Int = json.getInt("version")
    val engine: Int = json.getInt("engine")
    val title: String = json.getString("title")
    val category: String = json.getString("category")
    /** Every category the admin put it in, first one first. Lists from before several were possible name one. */
    val categories: List<String> = json.optJSONArray("categories")
        ?.let { a -> (0 until a.length()).mapNotNull { a.optString(it).takeIf(String::isNotBlank) } }
        ?.takeIf { it.isNotEmpty() } ?: listOf(category)
    val glsl: String = json.getString("glsl")
    val glslSha256: String = json.getString("glslSha256")
    val thumb: String = json.getString("thumb")
    val thumbSha256: String = json.getString("thumbSha256")
    val dimCenter: Boolean = json.optBoolean("dimCenter")
    val textures: List<String> = json.getJSONArray("textures").let { list ->
        (0 until list.length()).map { list.getJSONObject(it).getString("file") }
    }

    /** Code that lets this phone set the effect's controls counts as newer than the same version without. */
    fun newerThan(have: ScreenEffect) = version > have.version || (version == have.version && engine > have.engine)

    /** Throws when a control is one this app cannot set. */
    fun controls() = json.optJSONArray("params")?.let { a -> (0 until a.length()).map { EffectControl.read(a.getJSONObject(it)) } }
        .orEmpty().also { json.optJSONObject("detail")?.let(DetailLevels::read) }
}

/**
 * The effects published online. Everything here talks to the network or the disk,
 * so call it off the main thread. Nothing here runs while an alarm rings.
 */
object Catalog {
    private const val LIMIT = 1_000_000
    private const val MOST_DEFAULTS = 30

    // Only the owner's Studio holds the matching private key, so a changed list is refused.
    private const val PUBLIC_KEY =
        "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEOVqu3upD5maUAdL6hu7yn8V5CiKCyo+ZV4geEdGoJQ5RaFpKl/M+xwOV4EeCTX6Bq3l50Vegp2WoWa8kqYPIuA=="

    private val ID = Regex("[a-z][a-z0-9]*")
    private val PATH = Regex("(fx|fx2|thumb)/[a-z0-9]+-[0-9]+\\.(glsl|jpg)")

    /** The published effects this app can use. The screens redraw when this changes. */
    var published by mutableStateOf<List<CatalogEntry>>(emptyList())
        private set

    /** The categories in the order the admin keeps them. Empty until a list that names them arrives. */
    var categoryOrder by mutableStateOf<List<String>>(emptyList())
        private set

    /** Each effect's categories, the app's own included, as the latest list has them. */
    var categoriesOf by mutableStateOf<Map<String, List<String>>>(emptyMap())
        private set

    /** The effects every phone gets by itself, in the Studio's order. Null when the list does not name any. */
    var defaults by mutableStateOf<List<String>?>(null)
        private set

    /** Every effect that is published, also one this app has or cannot use. */
    var online by mutableStateOf<Set<String>>(emptySet())
        private set

    /** The defaults are being fetched right now. */
    private var fetching by mutableStateOf(false)
    private val fetchOnce = Mutex()

    /** The categories an effect is in: from the list when it names them, otherwise the one it came with. */
    fun categoriesFor(id: String, fallback: String): List<String> = categoriesOf[id]?.takeIf { it.isNotEmpty() } ?: listOf(fallback)

    private class Opened(
        val seq: Int, val entries: List<CatalogEntry>, val order: List<String>, val categories: Map<String, List<String>>,
        val defaults: List<String>?, val online: Set<String>,
    )

    private fun use(list: Opened) {
        published = list.entries
        categoryOrder = list.order
        categoriesOf = list.categories
        defaults = list.defaults
        online = list.online
    }

    /** Newer versions of effects on this phone, for the user to download. Those of the defaults come by themselves. */
    val updates: List<CatalogEntry>
        get() {
            val have = Effects.all.associateBy { it.shader }
            // The app is getting the defaults itself. One that did not work shows here afterwards, to try again.
            val coming = if (fetching) defaults.orEmpty() else emptyList()
            return published.filter { entry -> entry.id !in coming && have[entry.id]?.let(entry::newerThan) == true }
        }

    /** Gets the default effects that are missing here or newer online. One that fails is tried again at the next start. */
    fun fetchDefaults(context: Context) {
        if (!fetchOnce.tryLock()) return
        try {
            fetching = true
            for (id in defaults.orEmpty()) {
                val entry = published.firstOrNull { it.id == id } ?: continue
                val have = Effects.all.firstOrNull { it.shader == id }
                if (have != null && !entry.newerThan(have)) continue
                if (ringing(context)) return
                install(context, entry, byItself = true)
            }
        } finally {
            fetching = false
            fetchOnce.unlock()
        }
    }

    private fun ringing(context: Context) = Store(context).runtime.active != null

    /** Looks for new and updated effects. Without a connection, the list from last time stays. */
    @Synchronized
    fun refresh(context: Context) {
        if (published.isEmpty()) runCatching { saved(context) }.onSuccess(::use)
        runCatching { fetch(context) }
            .onSuccess(::use)
            .onFailure { Log.w("ChargeAlarm", "Effect list not updated: $it") }
    }

    private fun fetch(context: Context): Opened {
        val bytes = download("catalog.json")
        val signature = download("catalog.sig")
        val opened = open(context, bytes, signature)
        val seq = opened.seq
        val prefs = context.getSharedPreferences("catalog", Context.MODE_PRIVATE)
        // An old list served again could bring back an effect that was taken down.
        require(seq >= prefs.getInt("seq", 0)) { "the list is older than the last one" }
        File(context.filesDir, "catalog.json").writeBytes(bytes)
        File(context.filesDir, "catalog.sig").writeBytes(signature)
        prefs.edit().putInt("seq", seq).apply()
        return opened
    }

    private fun saved(context: Context) =
        open(context, File(context.filesDir, "catalog.json").readBytes(), File(context.filesDir, "catalog.sig").readBytes())

    /** Checks the signature, then reads the list. Entries this app cannot use are left out. */
    private fun open(context: Context, bytes: ByteArray, signature: ByteArray): Opened {
        val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.decode(PUBLIC_KEY, Base64.DEFAULT)))
        val check = Signature.getInstance("SHA256withECDSA").apply { initVerify(key); update(bytes) }
        require(check.verify(Base64.decode(String(signature).trim(), Base64.DEFAULT))) { "the list's signature is wrong" }
        val o = JSONObject(String(bytes))
        require(o.getInt("schema") == 1) { "unknown kind of list" }
        val textures = context.assets.list("").orEmpty().toSet()
        val list = o.getJSONArray("effects")
        val entries = (0 until list.length())
            .mapNotNull { runCatching { CatalogEntry(list.getJSONObject(it)) }.getOrNull() }
            .filter { entry ->
                entry.engine in Effects.engines && ID.matches(entry.id) && PATH.matches(entry.glsl) && PATH.matches(entry.thumb) &&
                    textures.containsAll(entry.textures) &&
                    // Not newer than the one that came with the app: nothing to offer.
                    builtInEffects.none { it.shader == entry.id && it.version >= entry.version } &&
                    // A version 2 entry must say which controls the app sets, or the effect would draw with them at zero.
                    (entry.engine != Effects.LIVE_ENGINE || runCatching { entry.controls() }.isSuccess)
            }
            // The list holds each effect twice, once for older apps. This app takes the one it can set controls in.
            .groupBy { it.id to it.version }.values.map { same -> same.maxBy { it.engine } }
        // Newer lists name the categories in order, and those of the app's own effects too.
        val names = { a: org.json.JSONArray? -> a?.let { (0 until it.length()).mapNotNull { i -> it.optString(i).takeIf(String::isNotBlank) } }.orEmpty() }
        val order = names(o.optJSONArray("categories"))
        val categories = mutableMapOf<String, List<String>>()
        o.optJSONObject("builtInCategories")?.let { b -> for (id in b.keys()) names(b.optJSONArray(id)).takeIf { it.isNotEmpty() }?.let { categories[id] = it } }
        // Read from the list itself, so an effect this app leaves out still keeps its categories.
        for (i in 0 until list.length()) list.optJSONObject(i)?.let { e ->
            val id = e.optString("id"); val all = names(e.optJSONArray("categories"))
            if (id.isNotEmpty() && all.isNotEmpty() && order.isNotEmpty()) categories[id] = all
        }
        val online = (0 until list.length()).mapNotNull { list.optJSONObject(it)?.optString("id") }.toSet()
        val defaults = names(o.optJSONArray("defaults")).filter(ID::matches).distinct().take(MOST_DEFAULTS).takeIf { it.isNotEmpty() }
        return Opened(o.getInt("seq"), entries, order, categories, defaults, online)
    }

    /** The picture for an effect that is not on the phone yet. */
    fun thumb(context: Context, entry: CatalogEntry): File? = runCatching {
        val file = File(context.cacheDir, "${entry.id}-${entry.version}.jpg")
        if (!file.isFile || sha256(file.readBytes()) != entry.thumbSha256) {
            file.writeBytes(checked(entry.thumb, entry.thumbSha256))
        }
        file
    }.getOrNull()

    /** Downloads an effect and keeps it, so it also works offline. Null when that did not work. [byItself]: nobody asked for it. */
    @Synchronized
    fun install(context: Context, entry: CatalogEntry, byItself: Boolean = false): ScreenEffect? = runCatching {
        val folder = Effects.folder(context).apply { mkdirs() }
        val next = File(folder, ".next").apply { deleteRecursively(); mkdirs() }
        File(next, "effect.glsl").writeBytes(checked(entry.glsl, entry.glslSha256))
        File(next, "thumb.jpg").writeBytes(checked(entry.thumb, entry.thumbSha256))
        File(next, "entry.json").writeText(entry.json.toString())
        val target = File(folder, entry.id)
        // An effect someone downloaded stays theirs when the app updates it.
        if (if (target.exists()) File(target, Effects.AUTO).exists() else byItself) File(next, Effects.AUTO).createNewFile()
        // An alarm that is on screen keeps the effect it has.
        if (byItself) check(!ringing(context)) { "an alarm is ringing" }
        // Move the old one aside first, so a failure here does not lose it.
        val old = File(folder, ".old").apply { deleteRecursively() }
        if (target.exists()) check(target.renameTo(old)) { "could not replace the effect" }
        if (!next.renameTo(target)) {
            old.renameTo(target)
            error("could not save the effect")
        }
        // Kept for a phone where the new one does not run. Only the last one.
        if (old.exists()) {
            File(old, Effects.PREVIOUS).deleteRecursively()
            old.renameTo(File(target, Effects.PREVIOUS))
        }
        Effects.reload(context)
        Effects.all.first { it.shader == entry.id }
    }.onFailure { Log.w("ChargeAlarm", "Effect ${entry.id} not downloaded: $it") }.getOrNull()

    private fun checked(path: String, sha: String) =
        download(path).also { require(sha256(it) == sha) { "$path does not match the list" } }

    fun sha256(bytes: ByteArray) =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    fun download(path: String): ByteArray {
        val connection = URL("${BuildConfig.CATALOG_URL}/$path").openConnection() as HttpURLConnection
        connection.connectTimeout = 10_000
        connection.readTimeout = 10_000
        try {
            check(connection.responseCode == 200) { "$path: HTTP ${connection.responseCode}" }
            val out = ByteArrayOutputStream()
            connection.inputStream.use { input ->
                val buffer = ByteArray(8192)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    out.write(buffer, 0, n)
                    check(out.size() <= LIMIT) { "$path is too large" }
                }
            }
            return out.toByteArray()
        } finally {
            connection.disconnect()
        }
    }
}
