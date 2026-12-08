package com.farih.chargealarm

sealed interface Decision {
    data object None : Decision
    data object Dismiss : Decision
    data class Fire(val kind: AlertKind, val percent: Int) : Decision
}

/** The alert rules, the same as check() in the Mac app. No Android code here. */
object AlertEngine {
    fun decide(battery: BatteryState, settings: AppSettings, runtime: Runtime, now: Long): Pair<Decision, Runtime> {
        val reset = AlertKind.entries.filter { it.isResetBy(battery) }.toSet()
        var state = runtime.copy(snoozedUntil = runtime.snoozedUntil - reset, stopped = runtime.stopped - reset)

        var decision: Decision = Decision.None
        val active = state.active
        if (active != null && !active.isTest) {
            val config = settings[active.kind]
            if (settings.paused || !config.enabled || !active.kind.matches(battery, config.level)) {
                decision = Decision.Dismiss
                state = state.copy(active = null)
            }
        }

        if (state.active != null || settings.paused) return decision to state
        for (kind in AlertKind.entries) {
            val config = settings[kind]
            if (!config.enabled || !config.hasOutput || kind in state.stopped) continue
            if (!kind.matches(battery, config.level)) continue
            if ((state.snoozedUntil[kind] ?: 0L) > now) continue
            return Decision.Fire(kind, battery.percent) to state.copy(
                active = Active(kind, isTest = false, percent = battery.percent),
                snoozedUntil = state.snoozedUntil - kind,
            )
        }
        return decision to state
    }

    fun snooze(runtime: Runtime, minutes: Int, now: Long): Runtime {
        val active = runtime.active ?: return runtime
        val snoozed = if (active.isTest) runtime.snoozedUntil
                      else runtime.snoozedUntil + (active.kind to now + minutes * 60_000L)
        return runtime.copy(snoozedUntil = snoozed, active = null)
    }

    fun stop(runtime: Runtime): Runtime {
        val active = runtime.active ?: return runtime
        return runtime.copy(stopped = if (active.isTest) runtime.stopped else runtime.stopped + active.kind, active = null)
    }
}
