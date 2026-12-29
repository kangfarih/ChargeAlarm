package com.farih.chargealarm

import org.json.JSONObject
import android.app.AlarmManager
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Stays running to watch the battery, because Android only reports changes to a live app. */
class MonitorService : Service() {
    private lateinit var store: Store
    private lateinit var alarm: Alarm
    private val handler = Handler(Looper.getMainLooper())
    private val awake by lazy {
        getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "chargealarm:test")
            .apply { setReferenceCounted(false) }
    }
    private var shown: String? = null
    // True until the saved alarm state has been dealt with after a (re)start.
    private var stale = true

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val battery = batteryState(intent) ?: return
            showStatus(battery)
            check(battery)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        store = Store(this)
        alarm = Alarm(this)
        Alarm.createChannel(this)
        foreground(currentBattery(this))
        ContextCompat.registerReceiver(
            this, receiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        store.runtime.snoozedUntil.values.filter { it > System.currentTimeMillis() }.minOrNull()
            ?.let { schedule(CHECK, it) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        foreground(currentBattery(this))
        // A button pressed on a leftover alarm must still apply to that alarm.
        if (intent?.action in listOf(SNOOZE, STOP, TEST, REPEAT)) stale = false
        when (intent?.action) {
            CHECK -> currentBattery(this)?.let(::check)
            SNOOZE -> {
                val minutes = store.settings.snoozeMinutes
                val before = store.runtime
                val after = AlertEngine.snooze(before, minutes, System.currentTimeMillis())
                store.runtime = after
                dismiss()
                before.active?.let { active -> after.snoozedUntil[active.kind]?.let { schedule(CHECK, it) } }
            }
            STOP -> {
                store.runtime = AlertEngine.stop(store.runtime)
                dismiss()
            }
            TEST -> intent.getStringExtra(KIND)?.let { name ->
                val kind = AlertKind.valueOf(name)
                val trial = if (intent.hasExtra(EFFECT)) Trial(
                    Effects.find(intent.getStringExtra(EFFECT).orEmpty()),
                    intent.getFloatExtra(SPEED, 1f), intent.getFloatExtra(INTENSITY, 1f),
                    runCatching { Tuning.read(JSONObject(intent.getStringExtra(TUNING).orEmpty())) }.getOrDefault(Tuning()),
                ) else null
                val active = Active(kind, isTest = true, percent = store.settings[kind].level, trial)
                store.runtime = store.runtime.copy(active = active)
                ring(active)
                // Without the overlay a phone in use shows only a banner. A test should show the look too.
                val config = store.settings.ringing(active)
                if (config.fullScreen && (config.playing == null || !Settings.canDrawOverlays(this))) {
                    startActivity(Intent(this, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
            }
            TEST_LOCKED -> store.lockTestAt.let { at ->
                val wait = at - System.currentTimeMillis()
                if (at > 0 && wait > 0) {
                    // A locked phone may sleep before the time is up.
                    awake.acquire(wait + LockTest.OPENS_IN_MS + 2_000)
                    handler.postDelayed({ if (store.lockTestAt == at) ringLocked() }, wait)
                    // Left ringing, a test nobody sees would keep real alarms from starting.
                    handler.postDelayed({ if (store.lockTestAt == at) missed() }, wait + LockTest.OPENS_IN_MS)
                }
            }
            REPEAT -> store.runtime.active?.let(::ring)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        unregisterReceiver(receiver)
        handler.removeCallbacksAndMessages(null)
        alarm.stop()
        super.onDestroy()
    }

    private fun check(battery: BatteryState) {
        if (stale) {
            // An alarm that was ringing when the app was killed is no longer audible:
            // forget it and its notification, so it rings again if it still applies.
            stale = false
            store.runtime = store.runtime.copy(active = null)
            alarm.stop()
        }
        val (decision, runtime) = AlertEngine.decide(battery, store.settings, store.runtime, System.currentTimeMillis())
        if (runtime != store.runtime) store.runtime = runtime
        when (decision) {
            is Decision.Fire -> runtime.active?.let(::ring)
            Decision.Dismiss -> dismiss()
            Decision.None -> Unit
        }
    }

    private fun ring(active: Active) {
        val settings = store.settings
        val config = settings.ringing(active)
        alarm.start(active.kind, active.percent, config, settings.snoozeMinutes)
        cancel(REPEAT)
        if (config.repeatMinutes > 0) schedule(REPEAT, System.currentTimeMillis() + config.repeatMinutes * 60_000L)
    }

    /** The test on a locked phone. The alarm screen itself reports that it opened. */
    private fun ringLocked() {
        val settings = store.settings
        val kind = LockTest.kind(settings)
        val inUse = getSystemService(PowerManager::class.java).isInteractive &&
            !getSystemService(KeyguardManager::class.java).isKeyguardLocked
        if (inUse || kind == null) return store.endLockTest(LockTest.IN_USE)
        val active = Active(kind, isTest = true, percent = settings[kind].level)
        store.runtime = store.runtime.copy(active = active)
        ring(active)
    }

    private fun missed() {
        store.endLockTest(LockTest.MISSED)
        if (store.runtime.active?.isTest != true) return
        store.runtime = AlertEngine.stop(store.runtime)
        dismiss()
    }

    private fun dismiss() {
        cancel(REPEAT)
        alarm.stop()
    }

    /** Wakes the service at a set time, even while the phone sleeps. */
    private fun schedule(action: String, at: Long) {
        val alarms = getSystemService(AlarmManager::class.java)
        val intent = pending(this, action, action.hashCode())
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        } else {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        }
    }

    private fun cancel(action: String) {
        getSystemService(AlarmManager::class.java).cancel(pending(this, action, action.hashCode()))
    }

    private fun foreground(battery: BatteryState?) {
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Battery monitor", NotificationManager.IMPORTANCE_MIN)
        )
        val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
        ServiceCompat.startForeground(this, ID, status(battery), type)
    }

    private fun showStatus(battery: BatteryState) {
        if (battery.summary == shown) return
        getSystemService(NotificationManager::class.java).notify(ID, status(battery))
    }

    private fun status(battery: BatteryState?): Notification {
        shown = battery?.summary
        val open = PendingIntent.getActivity(
            this, 1, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_battery)
            .setContentTitle(battery?.let { "Watching battery: ${it.summary}" } ?: "Watching battery")
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    companion object {
        const val CHECK = "check"
        const val SNOOZE = "snooze"
        const val STOP = "stop"
        const val TEST = "test"
        const val REPEAT = "repeat"
        const val TEST_LOCKED = "testLocked"
        const val KIND = "kind"
        private const val EFFECT = "effect"
        private const val SPEED = "speed"
        private const val INTENSITY = "intensity"
        private const val TUNING = "tuning"
        private const val CHANNEL = "monitor"
        private const val ID = 1

        fun start(context: Context, action: String = CHECK, kind: AlertKind? = null) {
            val intent = Intent(context, MonitorService::class.java).setAction(action)
            if (kind != null) intent.putExtra(KIND, kind.name)
            context.startForegroundService(intent)
        }

        /** Rings in a few seconds, for a phone that is locked by then. */
        fun testLocked(context: Context, store: Store) {
            store.lockTestAt = System.currentTimeMillis() + LockTest.WAIT_MS
            start(context, TEST_LOCKED)
        }

        /** Rings [kind] for real with an effect that is not saved, so it can be tried first. */
        fun test(context: Context, kind: AlertKind, trial: Trial) {
            context.startForegroundService(
                Intent(context, MonitorService::class.java).setAction(TEST).putExtra(KIND, kind.name)
                    .putExtra(EFFECT, trial.effect?.key ?: "")
                    .putExtra(SPEED, trial.speed).putExtra(INTENSITY, trial.intensity)
                    .putExtra(TUNING, trial.tuning.toJson().toString())
            )
        }

        fun pending(context: Context, action: String, code: Int): PendingIntent =
            PendingIntent.getForegroundService(
                context, code, Intent(context, MonitorService::class.java).setAction(action),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
    }
}
