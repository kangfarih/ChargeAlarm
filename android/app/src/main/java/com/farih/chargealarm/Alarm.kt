package com.farih.chargealarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log

private const val SHORT_SOUND_MS = 3_000
private const val GAP_MS = 1_000L

/** A beep repeated back to back is one long noise, so it pauses between plays. */
private fun repeatWithGap(player: MediaPlayer) {
    val handler = Handler(Looper.getMainLooper())
    player.isLooping = false
    // start() fails on a player released during the pause, which is how the sound is stopped.
    player.setOnCompletionListener { handler.postDelayed({ runCatching { it.start() } }, GAP_MS) }
}

/**
 * A ready-to-start player on the alarm stream. A sound that cannot be opened
 * falls back to a system sound, so the alarm is never silent.
 */
fun openPlayer(context: Context, soundUri: String?, volume: Float, loop: Boolean): MediaPlayer? {
    val candidates = listOfNotNull(
        soundUri?.let(Uri::parse),
        RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_ALARM),
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
    )
    for (uri in candidates) {
        val player = MediaPlayer()
        try {
            player.setAudioAttributes(
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
            )
            player.setDataSource(context, uri)
            player.isLooping = loop
            player.setVolume(volume, volume)
            player.prepare()
            if (loop && player.duration in 1..SHORT_SOUND_MS) repeatWithGap(player)
            return player
        } catch (e: Exception) {
            Log.w("ChargeAlarm", "Cannot play $uri", e)
            player.release()
        }
    }
    return null
}

/** The sound and the notification of one alarm. */
class Alarm(private val context: Context) {
    private val notifications = context.getSystemService(NotificationManager::class.java)
    private val handler = Handler(Looper.getMainLooper())
    private val wakeLock = context.getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "chargealarm:ring")
        .apply { setReferenceCounted(false) }
    private var player: MediaPlayer? = null

    fun start(kind: AlertKind, percent: Int, config: AlertConfig, snoozeMinutes: Int) {
        stop()
        val title = config.filled(config.title, percent)
        val message = config.filled(config.message, percent)

        createChannel(context)
        val screen = PendingIntent.getActivity(
            context, 10, Intent(context, AlarmActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        // The same screen, opened by the phone instead of a tap.
        val byItself = PendingIntent.getActivity(
            context, 14, Intent(context, AlarmActivity::class.java).putExtra(AlarmActivity.BY_ITSELF, true),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val builder = Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_battery)
            .setContentTitle(title)
            .setContentText(message)
            .setColor(config.color.toInt())
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(screen)
            // Swiping the notification away snoozes, so no sound is left without controls.
            .setDeleteIntent(MonitorService.pending(context, MonitorService.SNOOZE, 13))
            .addAction(action("Snooze $snoozeMinutes min", MonitorService.SNOOZE, 11))
            .addAction(action(kind.stopTitle, MonitorService.STOP, 12))
        if (config.fullScreen) builder.setFullScreenIntent(byItself, true)
        notifications.notify(ID, builder.build())
        if (config.fullScreen) config.playing?.let {
            AlarmOverlay.show(context, kind, percent, it, snoozeMinutes, config.speed, config.intensity, config.tuning)
        }

        if (config.playSound) play(config)
    }

    fun stop() {
        handler.removeCallbacksAndMessages(null)
        silence()
        AlarmOverlay.hide()
        notifications.cancel(ID)
    }

    private fun play(config: AlertConfig) {
        val once = config.ringSeconds <= 1
        val next = openPlayer(context, config.soundUri, config.volume, loop = !once) ?: return
        player = next
        val limit = if (once) 30_000L else config.ringSeconds * 1000L
        wakeLock.acquire(limit + 1000)
        if (once) next.setOnCompletionListener { silence() }
        handler.postDelayed(::silence, limit)
        next.start()
    }

    private fun silence() {
        player?.release()
        player = null
        if (wakeLock.isHeld) wakeLock.release()
    }

    private fun action(title: String, command: String, code: Int): Notification.Action =
        Notification.Action.Builder(null, title, MonitorService.pending(context, command, code)).build()

    companion object {
        const val CHANNEL = "alarm"
        private const val ID = 2

        fun createChannel(context: Context) {
            context.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL, "Alarms", NotificationManager.IMPORTANCE_HIGH).apply {
                    setSound(null, null)     // the app plays the sound itself
                }
            )
        }
    }
}
