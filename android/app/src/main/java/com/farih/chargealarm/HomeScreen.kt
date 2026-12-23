package com.farih.chargealarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import androidx.compose.animation.core.animateFloatAsState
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import kotlin.math.cos
import kotlin.math.sin

/** The battery now, what is ringing, and what each alert will do. */
@Composable
fun HomeScreen(
    store: Store, resumes: Int, updates: UpdateChecker, onChooseEffect: (AlertKind) -> Unit, onEditAlerts: () -> Unit,
) {
    val context = LocalContext.current
    val (settings, update) = rememberSettings(store)
    var battery by remember { mutableStateOf<BatteryState?>(null) }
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
    val track = MaterialTheme.colorScheme.surfaceContainerHighest
    val fill = MaterialTheme.colorScheme.primary
    val mark = MaterialTheme.colorScheme.onSurfaceVariant
    val sweep by animateFloatAsState((battery?.percent ?: 0) / 100f * 270f, label = "battery")
    Box(Modifier.fillMaxWidth().padding(top = 8.dp), contentAlignment = Alignment.Center) {
        Canvas(
            Modifier.size(196.dp).clip(CircleShape)
                .clickable(enabled = battery != null, onClickLabel = "Battery details", onClick = onClick)
        ) {
            val stroke = Stroke(14.dp.toPx(), cap = StrokeCap.Round)
            val corner = Offset(stroke.width / 2, stroke.width / 2)
            val arc = size.copy(width = size.width - stroke.width, height = size.height - stroke.width)
            drawArc(track, 135f, 270f, false, corner, arc, style = stroke)
            drawArc(fill, 135f, sweep, false, corner, arc, style = stroke)
            val radius = (size.width - stroke.width) / 2
            for (config in listOf(settings.full, settings.low)) {
                if (!config.enabled) continue
                val angle = Math.toRadians(135 + config.level / 100.0 * 270)
                val direction = Offset(cos(angle).toFloat(), sin(angle).toFloat())
                drawLine(
                    mark, center + direction * (radius - 13.dp.toPx()), center + direction * (radius - 21.dp.toPx()),
                    3.dp.toPx(), StrokeCap.Round,
                )
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(battery?.let { "${it.percent}%" } ?: "–", fontSize = 48.sp, fontWeight = FontWeight.Light)
            Text(
                status,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/** Short facts under the gauge. A fact the phone does not report is left out. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FactsRow(facts: BatteryFacts, onClick: () -> Unit) {
    FlowRow(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        for (fact in facts.short + "Details") {
            val link = fact == "Details"
            Surface(
                onClick, shape = RoundedCornerShape(12.dp),
                color = if (link) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer,
            ) {
                Text(fact, Modifier.padding(horizontal = 12.dp, vertical = 8.dp), style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BatterySheet(battery: BatteryState?, facts: BatteryFacts, onClose: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onClose) {
        Column(Modifier.padding(start = 24.dp, end = 24.dp, bottom = 24.dp).verticalScroll(rememberScrollState())) {
            Text("Battery details", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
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

@Composable
private fun AlertSummary(
    kind: AlertKind, config: AlertConfig, onEnabled: (Boolean) -> Unit, onEffect: () -> Unit, onEdit: () -> Unit,
) {
    Panel {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(64.dp).clip(RoundedCornerShape(16.dp)).background(Color(config.color))) {
                if (config.effect != null) EffectPicture(config.effect, Modifier.fillMaxSize())
            }
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Text("${kind.label} alert", style = MaterialTheme.typography.titleMedium)
                Text(
                    (if (kind == AlertKind.FULL) "Rings when charged to " else "Rings when down to ") + "${config.level}%",
                    style = MaterialTheme.typography.bodySmall,
                )
                Text(
                    config.effect?.title ?: "No effect", style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Switch(config.enabled, onEnabled, Modifier.semantics { contentDescription = "${kind.label} alert" })
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilledTonalButton(onClick = onEffect) { Text("Change effect") }
            TextButton(onClick = onEdit) { Text("Edit alert") }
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
