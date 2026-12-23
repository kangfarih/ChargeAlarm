package com.farih.chargealarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/** The battery now, what is ringing, and what each alert will do. */
@Composable
fun HomeScreen(
    store: Store, resumes: Int, updates: UpdateChecker, onChooseEffect: (AlertKind) -> Unit, onEditAlerts: () -> Unit,
) {
    val context = LocalContext.current
    val (settings, update) = rememberSettings(store)
    var battery by remember { mutableStateOf(currentBattery(context)) }
    var facts by remember { mutableStateOf<BatteryFacts?>(null) }
    var details by rememberSaveable { mutableStateOf(false) }
    DisposableEffect(Unit) {
        fun read(intent: Intent) {
            battery = batteryState(intent)
            facts = batteryFacts(context, intent)
        }
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, intent: Intent) = read(intent)
        }
        // Registering hands back the last battery reading at once.
        ContextCompat.registerReceiver(
            context, receiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED,
        )?.let(::read)
        onDispose { context.unregisterReceiver(receiver) }
    }

    TabPage("Charge Alarm") {
        val status = when {
            battery == null -> "No battery found"
            settings.paused -> "Alerts paused"
            else -> facts?.status.orEmpty()
        }
        Gauge(battery, status, settings) { details = true }
        facts?.let { FactsRow(it) { details = true } }
        when (updates.state) {
            UpdateState.AVAILABLE -> Panel {
                Text("A new version is available.", style = MaterialTheme.typography.titleMedium)
                Button(onClick = { updates.start() }) { Text("Update") }
            }
            UpdateState.DOWNLOADING -> Panel { Text("Downloading the update…") }
            UpdateState.READY -> Panel {
                Text("The update is ready.", style = MaterialTheme.typography.titleMedium)
                Button(onClick = { updates.restart() }) { Text("Restart to install") }
            }
            UpdateState.NONE -> Unit
        }
        // Always reachable, even when notifications are off.
        var active by remember { mutableStateOf(store.runtime.active) }
        DisposableEffect(Unit) {
            val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> active = store.runtime.active }
            store.prefs.registerOnSharedPreferenceChangeListener(listener)
            active = store.runtime.active
            onDispose { store.prefs.unregisterOnSharedPreferenceChangeListener(listener) }
        }
        active?.let { ringing ->
            Panel {
                Text("${ringing.kind.label} alarm is on", style = MaterialTheme.typography.titleMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { MonitorService.start(context, MonitorService.SNOOZE) }) { Text("Snooze") }
                    OutlinedButton(onClick = { MonitorService.start(context, MonitorService.STOP) }) { Text("Stop") }
                }
            }
        }
        Warnings(resumes)
        if (settings.paused) {
            Panel(MaterialTheme.colorScheme.secondaryContainer) {
                Text("All alerts are paused, so nothing will ring.")
                TextButton(onClick = { update(settings.copy(paused = false)) }) { Text("Turn alerts back on") }
            }
        }
        for (kind in AlertKind.entries) {
            AlertSummary(
                kind, settings[kind], { update(settings.with(kind, settings[kind].copy(enabled = it))) },
                { onChooseEffect(kind) }, onEditAlerts,
            )
        }
    }
    val shown = facts
    if (details && shown != null) BatterySheet(battery, shown) { details = false }
}

/** The battery now, with marks where the two alerts ring. */
@Composable
private fun Gauge(battery: BatteryState?, status: String, settings: AppSettings, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val percent = battery?.percent ?: 0
    val low = if (settings.low.enabled) settings.low.level else 0
    val full = if (settings.full.enabled) settings.full.level.coerceAtLeast(low) else 100
    val fill by animateColorAsState(if (battery != null && percent <= low) colors.tertiary else colors.primary, label = "fill")
    // Fills up once when the app opens, then only moves with the battery.
    var opened by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) { opened = true }
    val level by animateFloatAsState(
        if (opened) percent.toFloat() else 0f, tween(900, easing = FastOutSlowInEasing), label = "battery",
    )
    val measurer = rememberTextMeasurer()
    val labels = MaterialTheme.typography.labelLarge.copy(color = colors.onSurfaceVariant)
        // Sized to the ring, not to the text setting: there is no room to grow beside it.
        .copy(fontSize = with(LocalDensity.current) { 14.dp.toSp() })
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Canvas(
            // Shorter than wide: the ring is open at the bottom.
            Modifier.size(272.dp, 236.dp).clip(RoundedCornerShape(48.dp))
                .clickable(enabled = battery != null, onClickLabel = "Battery details", onClick = onClick)
        ) {
            val stroke = Stroke(10.dp.toPx(), cap = StrokeCap.Round)
            val radius = size.width / 2 - 26.dp.toPx()      // leaves room for the level numbers outside
            val middle = Offset(size.width / 2, size.width / 2)
            val corner = middle - Offset(radius, radius)
            val arc = Size(radius * 2, radius * 2)
            fun angle(at: Float) = 135f + at * 2.7f
            // Space between the parts: the round end of each side, and a small gap.
            val end = Math.toDegrees((stroke.width / 2 / radius).toDouble()).toFloat() + 0.9f
            // Three parts: where the low alert rings, the quiet middle, and where the charged alert rings.
            val parts = listOf(
                Triple(0, low, colors.tertiaryContainer), Triple(low, full, colors.surfaceContainerHighest),
                Triple(full, 100, colors.primaryContainer),
            )
            for ((from, to, empty) in parts) {
                if (from == to) continue
                val start = angle(from.toFloat()) + if (from > 0) end else 0f
                val stop = angle(to.toFloat()) - if (to < 100) end else 0f
                drawArc(empty, start, (stop - start).coerceAtLeast(0.1f), false, corner, arc, style = stroke)
                val filled = min(angle(level), stop)
                if (level > from && filled > start) drawArc(fill, start, filled - start, false, corner, arc, style = stroke)
            }
            for (at in listOf(low, full)) {
                if (at == 0 || at == 100) continue
                val turn = Math.toRadians(angle(at.toFloat()).toDouble())
                val text = measurer.measure("$at", labels)
                val spot = middle + Offset(cos(turn).toFloat(), sin(turn).toFloat()) * (radius + 17.dp.toPx())
                drawText(text, topLeft = spot - Offset(text.size.width / 2f, text.size.height / 2f))
            }
        }
        Column(Modifier.padding(top = 36.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(battery?.let { "${it.percent}%" } ?: "–", style = MaterialTheme.typography.displayLarge)
            Text(status, style = MaterialTheme.typography.bodyLarge, color = colors.onSurfaceVariant)
        }
    }
}

/** Short facts under the gauge. A fact the phone does not report is left out. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FactsRow(facts: BatteryFacts, onClick: () -> Unit) {
    if (facts.short.isEmpty()) return
    // Wraps to a second line when large text leaves no room.
    FlowRow(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).clickable(onClickLabel = "Battery details", onClick = onClick)
            .padding(vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceEvenly, verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        for ((value, name) in facts.short) {
            Column(Modifier.padding(horizontal = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(value, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
                Text(
                    name, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BatterySheet(battery: BatteryState?, facts: BatteryFacts, onClose: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onClose) {
        Column(Modifier.padding(start = 24.dp, end = 24.dp, bottom = 24.dp).verticalScroll(rememberScrollState())) {
            Text("Battery details", style = MaterialTheme.typography.titleLarge)
            val level = battery?.let { listOf("Level" to "${it.percent}%") }.orEmpty()
            for ((name, value) in level + facts.all) {
                Row(Modifier.fillMaxWidth().padding(vertical = 14.dp)) {
                    Text(name, Modifier.weight(1f))
                    Text(value, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            }
            Text(
                "Only what this phone reports is listed.", Modifier.padding(top = 12.dp),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AlertSummary(
    kind: AlertKind, config: AlertConfig, onEnabled: (Boolean) -> Unit, onEffect: () -> Unit, onEdit: () -> Unit,
) {
    Panel {
        Row(verticalAlignment = Alignment.CenterVertically) {
            // A small copy of the screen that will ring.
            Box(
                Modifier.size(84.dp, 124.dp).alpha(if (config.enabled) 1f else 0.4f).clip(RoundedCornerShape(16.dp))
                    .background(Color(config.color)).clickable(onClickLabel = "Change effect", onClick = onEffect),
                contentAlignment = Alignment.Center,
            ) {
                if (config.effect != null) {
                    EffectPicture(config.effect, Modifier.fillMaxSize())
                    Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.25f)))
                }
                Text("${config.level}%", style = MaterialTheme.typography.titleLarge, color = Color.White)
            }
            Column(Modifier.weight(1f).padding(start = 16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("${kind.label} alert", Modifier.weight(1f).padding(end = 8.dp), style = MaterialTheme.typography.titleMedium)
                    Switch(config.enabled, onEnabled, Modifier.semantics { contentDescription = "${kind.label} alert" })
                }
                Text(
                    if (!config.enabled) "Off"
                    else (if (kind == AlertKind.FULL) "Rings when charged to " else "Rings when down to ") + "${config.level}%",
                    style = MaterialTheme.typography.bodyMedium,
                )
                Text(
                    config.effect?.title ?: "No effect", style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                FlowRow(Modifier.offset(x = (-12).dp)) {
                    TextButton(onClick = onEffect) { Text("Change effect") }
                    TextButton(onClick = onEdit) { Text("Edit alert") }
                }
            }
        }
    }
}

/** Says what will not work, with a button to the system setting that fixes it. */
@Composable
private fun Warnings(resumes: Int) {
    val context = LocalContext.current
    // `resumes` changes when the app returns from system settings, which re-reads these.
    val problems = remember(resumes) { phoneAccess(context).filter { !it.allowed && it.warning != null } }
    for (problem in problems) {
        Panel(MaterialTheme.colorScheme.secondaryContainer) {
            Text(problem.warning.orEmpty(), style = MaterialTheme.typography.bodyMedium)
            TextButton(onClick = { problem.open(context) }) { Text("Open settings") }
        }
    }
}
