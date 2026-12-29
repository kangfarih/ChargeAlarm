package com.farih.chargealarm

import android.annotation.SuppressLint
import android.content.Context
import android.provider.Settings
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.android.gms.tasks.Tasks
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityException
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest
import com.google.android.play.core.integrity.model.StandardIntegrityErrorCode
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import kotlin.math.ln

/**
 * How many people like each effect, and which ones this phone likes. The server keeps one like for each
 * effect and phone, and asks Google whether it came from this app on a real phone.
 * [refresh] and [set] use the network, so call them off the main thread.
 */
object Likes {
    private const val JUST_NOW = 90_000L     // longer than the server may serve an older count

    /** Likes for each effect id. The screens redraw when this changes. */
    var counts by mutableStateOf<Map<String, Int>>(emptyMap())
        private set
    var mine by mutableStateOf<Set<String>>(emptySet())
        private set

    /** False until the app's Google Cloud project is known: Google gives no proof without it. */
    val available = BuildConfig.PLAY_PROJECT != 0L || standIn

    // A debug build that talks to a server on the developer's computer. That server accepts a stand-in proof, the real one does not.
    private val standIn get() = BuildConfig.DEBUG && BuildConfig.CATALOG_URL.startsWith("http://")

    private val changed = mutableMapOf<String, Long>()
    private var provider: StandardIntegrityTokenProvider? = null

    private fun prefs(context: Context) = context.getSharedPreferences("likes", Context.MODE_PRIVATE)

    /** What this phone knew last time. Quick, and needs no connection. */
    fun load(context: Context) {
        mine = prefs(context).getStringSet("mine", null).orEmpty().toSet()
        counts = runCatching { read(prefs(context).getString("counts", null) ?: "{}") }.getOrDefault(emptyMap())
    }

    /** Without a connection, the numbers from last time stay. */
    @Synchronized
    fun refresh(context: Context) {
        runCatching { String(Catalog.download("api/likes")).also(::read) }
            .onSuccess { text ->
                prefs(context).edit().putString("counts", text).apply()
                // The list may be a minute old, so it must not undo a like from a moment ago.
                val own = counts.filterKeys { System.currentTimeMillis() - (changed[it] ?: 0) < JUST_NOW }
                counts = read(text) + own
            }
            .onFailure { Log.w("ChargeAlarm", "Likes not updated: $it") }
    }

    private fun read(text: String) = JSONObject(text).let { o -> o.keys().asSequence().associateWith { o.getInt(it) } }

    /** Likes an effect or takes that back. Returns null when it is saved, otherwise what to tell the user. */
    @Synchronized
    fun set(context: Context, id: String, liked: Boolean): String? = try {
        val device = device(context)
        val token = proof(context, Catalog.sha256("like|$id|$liked|$device".toByteArray()))
        val body = JSONObject().put("id", id).put("liked", liked).put("device", device).put("token", token)
        val count = send(body.toString()).getInt("likes")
        changed[id] = System.currentTimeMillis()
        counts = counts + (id to count)
        mine = if (liked) mine + id else mine - id
        prefs(context).edit().putStringSet("mine", mine).apply()
        null
    } catch (e: Refused) {
        e.message
    } catch (e: Exception) {
        Log.w("ChargeAlarm", "Like not saved: $e")
        "Could not save your like. Check your connection."
    }

    private class Refused(message: String) : Exception(message)

    /**
     * The same for this app on this phone, also after a reinstall. Only this scrambled form leaves the phone,
     * and other apps see a different one, so it cannot be used to follow anyone around.
     */
    @SuppressLint("HardwareIds")
    private fun device(context: Context): String {
        val id = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        if (id.isNullOrEmpty()) throw Refused("Likes do not work on this phone.")
        return Catalog.sha256("chargealarm|$id".toByteArray())
    }

    /** Google's proof for exactly this like. Only our server can have it read. */
    private fun proof(context: Context, hash: String): String {
        if (standIn) return "stand-in:$hash"
        repeat(2) { attempt ->
            try {
                val ready = provider ?: Tasks.await(
                    IntegrityManagerFactory.createStandard(context.applicationContext).prepareIntegrityToken(
                        PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(BuildConfig.PLAY_PROJECT).build(),
                    ), 30, TimeUnit.SECONDS,
                ).also { provider = it }
                return Tasks.await(ready.request(StandardIntegrityTokenRequest.builder().setRequestHash(hash).build()), 30, TimeUnit.SECONDS).token()
            } catch (e: ExecutionException) {
                provider = null
                val code = (e.cause as? StandardIntegrityException)?.errorCode
                Log.w("ChargeAlarm", "No proof from Google Play: $code")
                when (code) {
                    // It is only good for a while; the second attempt gets a new one.
                    StandardIntegrityErrorCode.INTEGRITY_TOKEN_PROVIDER_INVALID -> if (attempt == 1) throw e
                    StandardIntegrityErrorCode.TOO_MANY_REQUESTS -> throw Refused("Too many likes right now. Please try again later.")
                    StandardIntegrityErrorCode.API_NOT_AVAILABLE, StandardIntegrityErrorCode.PLAY_STORE_NOT_FOUND,
                    StandardIntegrityErrorCode.PLAY_SERVICES_NOT_FOUND, StandardIntegrityErrorCode.PLAY_STORE_VERSION_OUTDATED,
                    StandardIntegrityErrorCode.PLAY_SERVICES_VERSION_OUTDATED, StandardIntegrityErrorCode.CANNOT_BIND_TO_SERVICE,
                    -> throw Refused("Likes need an up-to-date Google Play on this phone.")
                    else -> throw e
                }
            }
        }
        throw IOException("no proof")
    }

    private fun send(body: String): JSONObject {
        val connection = URL("${BuildConfig.CATALOG_URL}/api/likes").openConnection() as HttpURLConnection
        connection.connectTimeout = 10_000
        connection.readTimeout = 20_000
        connection.requestMethod = "POST"
        connection.setRequestProperty("Content-Type", "application/json")
        connection.doOutput = true
        try {
            connection.outputStream.use { it.write(body.toByteArray()) }
            if (connection.responseCode == 200) return JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
            // The server says in plain words what is wrong.
            val why = runCatching { JSONObject(connection.errorStream.bufferedReader().use { it.readText() }).getString("error") }
            throw Refused(why.getOrDefault("Could not save your like. Please try again later."))
        } finally {
            connection.disconnect()
        }
    }
}

/** An effect as the Effects tab lists it: on this phone ([effect]), or only online so far ([entry]). */
class EffectItem(val id: String, val categories: List<String>, val effect: ScreenEffect? = null, val entry: CatalogEntry? = null) {
    /** The first category, which counts most toward what someone likes. */
    val category: String get() = categories.first()
}

/**
 * What someone may like, best first: the kinds of effect they like, use and download, then what is popular.
 * Worked out on the phone. What they already use or like comes later, because they know it.
 */
fun recommended(items: List<EffectItem>, settings: AppSettings, mine: Set<String>, counts: Map<String, Int>): List<EffectItem> {
    val inUse = AlertKind.entries.map { settings[it].effect?.shader }.toSet()
    fun interest(item: EffectItem) =
        (if (item.id in mine) 3f else 0f) + (if (item.id in inUse) 2f else 0f) +
            (if (item.effect?.source != null && !item.effect.auto && builtInEffects.none { it.shader == item.id }) 1f else 0f)
    val taste = items.groupBy { it.category }.mapValues { (_, group) -> group.sumOf { interest(it).toDouble() } }
    val all = taste.values.sum().coerceAtLeast(1.0)
    val most = ln(2.0 + (counts.values.maxOrNull() ?: 0))
    return items.sortedByDescending { item ->
        2 * (taste[item.category] ?: 0.0) / all + ln(1.0 + (counts[item.id] ?: 0)) / most +
            (if (item.effect == null) 0.25 else 0.0) - (if (item.id in mine || item.id in inUse) 1.5 else 0.0)
    }
}
