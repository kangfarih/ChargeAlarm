package com.farih.chargealarm

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.geometry.Offset
import androidx.compose.material3.RangeSlider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.Canvas
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.roundToInt

/** When each alert rings, and how it looks, sounds and reads. */
@Composable
fun AlertsScreen(store: Store, resumes: Int, onChooseEffect: (AlertKind) -> Unit) {
    val (settings, update) = rememberSettings(store)
    // Which alert each separate section is showing.
    val shown = remember { mutableStateMapOf<Section, AlertKind>() }
    var expanded by rememberSaveable { mutableStateOf<Section?>(null) }

    TabPage("Alerts") {
        // Both alerts share one card, so the styles below are in view too.
        Panel {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                // Low is on the left, as it is on the bar.
                for (kind in listOf(AlertKind.LOW, AlertKind.FULL)) {
                    AlertColumn(kind, settings[kind], Modifier.weight(1f)) { update(settings.with(kind, it)) }
                }
            }
            LevelBar(settings.full, settings.low) { full, low ->
                update(settings.with(AlertKind.FULL, full).with(AlertKind.LOW, low))
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            SwitchRow("Pause all alerts", settings.paused) { update(settings.copy(paused = it)) }
        }

        GroupTitle("Alert style")
        Panel {
            for (section in listOf(Section.LOOK, Section.SOUND, Section.WHEN, Section.TEXT)) {
                val separate = section in settings.separate
                val kind = if (separate) shown[section] ?: AlertKind.FULL else AlertKind.FULL
                val other = if (kind == AlertKind.FULL) AlertKind.LOW else AlertKind.FULL

                // A shared section writes every change to both alerts.
                fun change(config: AlertConfig) {
                    var next = settings.with(kind, config)
                    if (!separate) next = next.with(other, next[other].adopt(section, config))
                    update(next)
                }

                if (section != Section.LOOK) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                val open = expanded == section
                Row(
                    Modifier.fillMaxWidth().clickable { expanded = if (open) null else section }
                        .padding(vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(section.title, style = MaterialTheme.typography.titleMedium)
                        Text(
                            summary(section, settings), style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1,
                        )
                    }
                    val turn by animateFloatAsState(if (open) 180f else 0f, label = "arrow")
                    Icon(
                        Icons.Filled.KeyboardArrowDown, contentDescription = null, Modifier.rotate(turn),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                AnimatedVisibility(open) {
                    Column(Modifier.padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SwitchRow("Different for each alert", separate, "Separate ${section.title}") { on ->
                            if (on) {
                                update(settings.copy(separate = settings.separate + section))
                            } else {
                                // Both alerts take the settings of the one being looked at.
                                update(
                                    settings.with(other, settings[other].adopt(section, settings[kind]))
                                        .copy(separate = settings.separate - section)
                                )
                            }
                        }
                        if (separate) {
                            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                                AlertKind.entries.forEachIndexed { index, k ->
                                    SegmentedButton(
                                        selected = k == kind,
                                        onClick = { shown[section] = k },
                                        shape = SegmentedButtonDefaults.itemShape(index, AlertKind.entries.size),
                                    ) { Text(k.label) }
                                }
                            }
                        }
                        SectionRows(section, kind, settings[kind], resumes, onChooseEffect, ::change)
                    }
                }
            }
        }
    }
}

private fun summary(section: Section, settings: AppSettings): String {
    fun one(c: AlertConfig) = when (section) {
        Section.LOOK -> c.playing?.title ?: AlertConfig.colors.firstOrNull { it.second == c.color }?.first ?: "Plain"
        Section.SOUND -> if (c.ringSeconds <= 1) "Rings once" else "Rings ${c.ringSeconds} s"
        Section.WHEN -> listOfNotNull("Full screen".takeIf { c.fullScreen }, "Sound".takeIf { c.playSound })
            .joinToString(" + ").ifEmpty { "Nothing" }
        Section.TEXT -> c.title
    }
    return if (section !in settings.separate) one(settings.full) else "${one(settings.full)}  ·  ${one(settings.low)}"
}

@Composable
private fun AlertColumn(kind: AlertKind, config: AlertConfig, modifier: Modifier, onChange: (AlertConfig) -> Unit) {
    val context = LocalContext.current
    Column(modifier) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                kind.label, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Switch(
                config.enabled, { onChange(config.copy(enabled = it)) },
                Modifier.semantics { contentDescription = "${kind.label} alert" },
            )
        }
        Text("${config.level}%", style = MaterialTheme.typography.headlineLarge)
        TextButton(
            enabled = config.hasOutput,
            onClick = { MonitorService.start(context, MonitorService.TEST, kind) },
            modifier = Modifier.semantics { contentDescription = "Test ${kind.label} alarm" },
            contentPadding = PaddingValues(0.dp),
        ) { Text("Test") }
    }
}

/** Both alert levels on one bar: the low part fills from the left, the charged part to the right. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LevelBar(full: AlertConfig, low: AlertConfig, onChange: (full: AlertConfig, low: AlertConfig) -> Unit) {
    val colors = MaterialTheme.colorScheme
    val lowColor = if (low.enabled) colors.tertiary else colors.outline
    val fullColor = if (full.enabled) colors.primary else colors.outline

    // A handle stays inside its alert's range, and does not move while the alert is off.
    fun level(value: Float, kind: AlertKind, config: AlertConfig) =
        if (config.enabled) ((value / 5).roundToInt() * 5).coerceIn(kind.levels) else config.level

    @Composable
    fun Handle(color: Color, name: String) = Box(
        Modifier.size(22.dp).background(color, CircleShape).border(3.dp, colors.surface, CircleShape)
            .semantics { contentDescription = name }
    )

    RangeSlider(
        modifier = Modifier.keepSidewaysDrags(),
        value = low.level.toFloat()..full.level.toFloat(),
        onValueChange = {
            val newLow = level(it.start, AlertKind.LOW, low)
            val newFull = level(it.endInclusive, AlertKind.FULL, full)
            if (newLow != low.level || newFull != full.level) {
                onChange(full.copy(level = newFull), low.copy(level = newLow))
            }
        },
        valueRange = 0f..100f,
        steps = 19,
        startThumb = { Handle(lowColor, "Low battery level") },
        endThumb = { Handle(fullColor, "Charged level") },
        track = {
            Canvas(Modifier.fillMaxWidth().height(4.dp)) {
                fun line(from: Float, to: Float, color: Color) = drawLine(
                    color, Offset(size.width * from, center.y), Offset(size.width * to, center.y),
                    strokeWidth = size.height, cap = StrokeCap.Round,
                )
                line(0f, 1f, colors.surfaceContainerHighest)
                line(0f, low.level / 100f, lowColor)
                line(full.level / 100f, 1f, fullColor)
            }
        },
    )
}

/** Stops the tabs from swiping while a handle is dragged. The range slider alone lets the drag through. */
private fun Modifier.keepSidewaysDrags() = pointerInput(Unit) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false)
        do {
            val event = awaitPointerEvent()
            for (change in event.changes) {
                val moved = change.positionChange()
                if (abs(moved.x) > abs(moved.y)) change.consume()
            }
        } while (event.changes.any { it.pressed })
    }
}

@Composable
private fun SectionRows(
    section: Section, kind: AlertKind, config: AlertConfig, resumes: Int, onChooseEffect: (AlertKind) -> Unit,
    onChange: (AlertConfig) -> Unit,
) {
    val context = LocalContext.current
    when (section) {
        Section.WHEN -> {
            SwitchRow("Full-screen alarm", config.fullScreen) { onChange(config.copy(fullScreen = it)) }
            SwitchRow("Play alarm sound", config.playSound) { onChange(config.copy(playSound = it)) }
            if (!config.hasOutput) {
                Text("Nothing is selected, so this alert will do nothing.", color = MaterialTheme.colorScheme.error)
            }
            ChoiceRow(
                "Repeat", if (config.repeatMinutes == 0) "Do not repeat" else "Every ${config.repeatMinutes} min",
                listOf(0, 1, 2, 5, 10, 15).map { minutes ->
                    (if (minutes == 0) "Do not repeat" else "Every $minutes min") to
                        { onChange(config.copy(repeatMinutes = minutes)) }
                },
            )
        }
        Section.TEXT -> {
            OutlinedTextField(
                config.title, { onChange(config.copy(title = it)) },
                label = { Text("Title") }, modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                config.message, { onChange(config.copy(message = it)) },
                label = { Text("Message") }, modifier = Modifier.fillMaxWidth(),
            )
            Text("{percent} = battery now, {level} = alert level", style = MaterialTheme.typography.labelMedium)
        }
        Section.LOOK -> {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Effect", Modifier.weight(1f))
                TextButton(onClick = { onChooseEffect(kind) }) { Text("${config.playing?.title ?: "Off"} ›") }
            }
            Text(if (config.playing != null) "Colour behind the effect" else "Background colour")
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                for ((name, value) in AlertConfig.colors) {
                    Box(
                        Modifier.size(36.dp).background(Color(value), CircleShape)
                            .border(
                                if (value == config.color) 3.dp else 0.dp,
                                if (value == config.color) MaterialTheme.colorScheme.onSurface else Color.Transparent,
                                CircleShape,
                            )
                            .semantics { contentDescription = name }
                            .clickable { onChange(config.copy(color = value)) }
                    )
                }
            }
            val overlay = remember(resumes) { phoneAccess(context).first { it.id == Access.OVERLAY } }
            if (config.playing != null && !overlay.allowed) {
                Text(
                    "A locked phone shows the effect already. To also see it while you use the phone, " +
                        "allow Display over other apps.",
                    style = MaterialTheme.typography.bodySmall,
                )
                FilledTonalButton(onClick = { overlay.open(context) }) { Text("Allow") }
            }
        }
        Section.SOUND -> SoundRows(config, onChange)
    }
}
