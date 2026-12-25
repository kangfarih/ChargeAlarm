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
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import androidx.compose.runtime.mutableFloatStateOf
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
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** The battery now, what is ringing, and what each alert will do. */
@Composable
fun HomeScreen(
    store: Store, resumes: Int, updates: UpdateChecker, onChooseEffect: (AlertKind) -> Unit,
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

    TabPage("Battery Alarm") {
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
        AlertSetup(battery, settings, { kind, config -> update(settings.with(kind, config)) },
            { kind, on -> update(settings.withEffectOn(kind, on)) }, onChooseEffect)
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

/** Both alerts in one card: drag their levels on the line, and see the effect each one shows. */
@Composable
private fun AlertSetup(
    battery: BatteryState?, settings: AppSettings, onChange: (AlertKind, AlertConfig) -> Unit,
    onEffectOn: (AlertKind, Boolean) -> Unit, onEffect: (AlertKind) -> Unit,
) {
    // The level under the finger. It is saved on release, so passing the battery level on the way does not ring.
    var dragged by remember { mutableStateOf<Pair<AlertKind, Float>?>(null) }
    fun level(kind: AlertKind) = dragged?.takeIf { it.first == kind }?.second?.let { snap(kind, it) } ?: settings[kind].level
    fun save(kind: AlertKind, level: Int) {
        if (level != settings[kind].level) onChange(kind, settings[kind].copy(level = level))
    }
    Panel {
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            LevelLine(
                battery, settings, ::level,
                onDrag = { kind, by ->
                    val from = dragged?.takeIf { it.first == kind }?.second ?: settings[kind].level.toFloat()
                    dragged = kind to (from + by).coerceIn(kind.levels.first.toFloat(), kind.levels.last.toFloat())
                },
                onRelease = { kind ->
                    save(kind, level(kind))
                    dragged = null
                },
                onSet = ::save,
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                for (kind in AlertKind.entries) {
                    AlertRow(
                        kind, settings[kind], level(kind), { onChange(kind, settings[kind].copy(enabled = it)) },
                        { onEffectOn(kind, it) },
                    ) { onEffect(kind) }
                }
            }
        }
    }
}

private fun snap(kind: AlertKind, value: Float) = ((value / 5).roundToInt() * 5).coerceIn(kind.levels)

private val HANDLE_HEIGHT = 40.dp

/** The battery from empty to full, bottom to top, with a handle where each alert rings. */
@Composable
private fun LevelLine(
    battery: BatteryState?, settings: AppSettings, level: (AlertKind) -> Int, onDrag: (AlertKind, Float) -> Unit,
    onRelease: (AlertKind) -> Unit, onSet: (AlertKind, Int) -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    val low = settings.low.enabled && battery != null && battery.percent <= level(AlertKind.LOW)
    val fill = if (low) colors.tertiary else colors.primary
    val handleHeight = with(LocalDensity.current) { HANDLE_HEIGHT.toPx() }
    // How far a handle travels from 0 to 100.
    var travel by remember { mutableFloatStateOf(1f) }
    Box(
        Modifier.width(76.dp).fillMaxHeight().onSizeChanged { travel = (it.height - handleHeight).coerceAtLeast(1f) }
    ) {
        Canvas(Modifier.width(24.dp).fillMaxHeight().padding(vertical = HANDLE_HEIGHT / 2)) {
            fun line(to: Float, color: Color) = drawLine(
                color, Offset(center.x, size.height), Offset(center.x, size.height * (1 - to)), 6.dp.toPx(), StrokeCap.Round,
            )
            line(1f, colors.surfaceContainerHighest)
            if (battery != null && battery.percent > 0) line(battery.percent / 100f, fill)
        }
        // Handles that would cover each other are pushed apart, so both can always be grabbed.
        val gap = (level(AlertKind.FULL) - level(AlertKind.LOW)) / 100f * travel
        val push = ((handleHeight - gap) / 2).coerceAtLeast(0f)
        for (kind in AlertKind.entries) {
            val now = level(kind)
            val enabled = settings[kind].enabled
            val color = if (!enabled) colors.outline else if (kind == AlertKind.FULL) colors.primary else colors.tertiary
            Row(
                Modifier.fillMaxWidth().height(HANDLE_HEIGHT)
                    .offset { IntOffset(0, (travel * (1 - now / 100f) + if (kind == AlertKind.FULL) -push else push).roundToInt()) }
                    .draggable(
                        rememberDraggableState { onDrag(kind, -it / travel * 100) }, Orientation.Vertical, enabled,
                        onDragStopped = { onRelease(kind) },
                    )
                    .clearAndSetSemantics {
                        contentDescription = "${kind.label} level"
                        stateDescription = "$now%"
                        val range = kind.levels.first.toFloat()..kind.levels.last.toFloat()
                        progressBarRangeInfo = ProgressBarRangeInfo(now.toFloat(), range, (kind.levels.last - kind.levels.first) / 5 - 1)
                        if (enabled) setProgress { onSet(kind, snap(kind, it)); true } else disabled()
                    },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(24.dp).background(colors.surface, CircleShape).border(3.dp, color, CircleShape))
                Text(
                    "$now%", Modifier.padding(start = 6.dp), color = color, maxLines = 1, softWrap = false,
                    // Sized to the line, not to the text setting: there is no room to grow beside it.
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontSize = with(LocalDensity.current) { 16.dp.toSp() },
                    ),
                )
            }
        }
    }
}

@Composable
private fun AlertRow(
    kind: AlertKind, config: AlertConfig, level: Int, onEnabled: (Boolean) -> Unit, onEffectOn: (Boolean) -> Unit,
    onEffect: () -> Unit,
) {
    val playing = config.playing
    Row(verticalAlignment = Alignment.CenterVertically) {
        // A small copy of the screen that will ring.
        Box(
            Modifier.size(78.dp, 116.dp).alpha(if (config.enabled) 1f else 0.4f).clip(RoundedCornerShape(16.dp))
                .background(Color(config.color)).clickable(onClickLabel = "Change effect", onClick = onEffect),
            contentAlignment = Alignment.Center,
        ) {
            if (playing != null) {
                EffectPicture(playing, Modifier.fillMaxSize())
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.25f)))
            } else {
                Icon(LineIcon.EffectsOff.normal, contentDescription = null, Modifier.size(72.dp), Color.White.copy(alpha = 0.22f))
            }
            Text("$level%", style = MaterialTheme.typography.titleLarge, color = Color.White)
            // Only the animation: the alarm itself has the switch beside this picture.
            Box(
                Modifier.align(Alignment.BottomEnd).size(48.dp)
                    .toggleable(config.effectOn, enabled = config.enabled, role = Role.Switch, onValueChange = onEffectOn)
                    .semantics { contentDescription = "${kind.label} screen effect" },
                contentAlignment = Alignment.Center,
            ) {
                Box(Modifier.size(30.dp).background(if (playing != null) Color.White else Color.Black.copy(alpha = 0.45f), CircleShape), Alignment.Center) {
                    Icon(
                        if (playing != null) LineIcon.Effects.selected else LineIcon.EffectsOff.normal, contentDescription = null,
                        Modifier.size(20.dp), if (playing != null) Color.Black else Color.White,
                    )
                }
            }
        }
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (kind == AlertKind.FULL) kind.label else "Low", Modifier.weight(1f).padding(end = 8.dp),
                    style = MaterialTheme.typography.titleMedium,
                )
                Switch(config.enabled, onEnabled, Modifier.semantics { contentDescription = "${kind.label} alert" })
            }
            Text(
                if (config.enabled) playing?.title ?: "Effect off" else "Off", style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            TextButton(onClick = onEffect, Modifier.offset(x = (-12).dp)) { Text("Change effect", maxLines = 1, softWrap = false) }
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
