package com.farih.chargealarm

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Slider
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import kotlin.math.cos
import kotlin.math.sin
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat

@Composable
fun SettingsScreen(store: Store, resumes: Int, updates: UpdateChecker) {
    val context = LocalContext.current
    var settings by remember { mutableStateOf(store.settings) }
    // Which alert each separate section is showing.
    val shown = remember { mutableStateMapOf<Section, AlertKind>() }

    var expanded by rememberSaveable { mutableStateOf<Section?>(null) }

    fun update(next: AppSettings) {
        settings = next
        store.settings = next
        MonitorService.start(context)
    }

    var battery by remember { mutableStateOf(currentBattery(context)) }
    DisposableEffect(Unit) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, intent: Intent) { battery = batteryState(intent) }
        }
        ContextCompat.registerReceiver(
            context, receiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        onDispose { context.unregisterReceiver(receiver) }
    }

    Column(
        Modifier.fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
            .verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Charge Alarm", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
        Gauge(battery, settings)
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

        for (kind in AlertKind.entries) {
            AlertCard(kind, settings[kind]) { update(settings.with(kind, it)) }
        }
        Panel { SwitchRow("Pause all alerts", settings.paused) { update(settings.copy(paused = it)) } }

        Text(
            "Alert style", Modifier.padding(start = 8.dp, top = 8.dp),
            style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
        )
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
                    Text(if (open) "▴" else "▾", color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                        SectionRows(section, kind, settings[kind], resumes, ::change)
                    }
                }
            }
        }

        Panel {
            ChoiceRow("Snooze for", "${settings.snoozeMinutes} minutes", listOf(5, 10, 15, 30, 60).map {
                "$it minutes" to { update(settings.copy(snoozeMinutes = it)) }
            })
        }
        Text(
            "Credits: frost photo by Lordnikon (public domain), ambientCG Ice001 (CC0), " +
                "OpenGameArt cracks 3 (CC0).",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        val links = LocalUriHandler.current
        // openUri throws on a device with no browser.
        TextButton(onClick = { runCatching { links.openUri(PRIVACY_POLICY) } }) { Text("Privacy policy") }
        val version = remember { context.packageManager.getPackageInfo(context.packageName, 0).versionName }
        Text("Version $version", style = MaterialTheme.typography.bodySmall)
    }
}

private const val PRIVACY_POLICY = "https://github.com/kangfarih/ChargeAlarm/blob/main/docs/privacy-policy.md"

private fun summary(section: Section, settings: AppSettings): String {
    fun one(c: AlertConfig) = when (section) {
        Section.LOOK -> c.effect?.title ?: AlertConfig.colors.firstOrNull { it.second == c.color }?.first ?: "Plain"
        Section.SOUND -> if (c.ringSeconds <= 1) "Rings once" else "Rings ${c.ringSeconds} s"
        Section.WHEN -> listOfNotNull("Full screen".takeIf { c.fullScreen }, "Sound".takeIf { c.playSound })
            .joinToString(" + ").ifEmpty { "Nothing" }
        Section.TEXT -> c.title
    }
    return if (section !in settings.separate) one(settings.full) else "${one(settings.full)}  ·  ${one(settings.low)}"
}

/** The battery now, with marks where the two alerts ring. */
@Composable
private fun Gauge(battery: BatteryState?, settings: AppSettings) {
    val track = MaterialTheme.colorScheme.surfaceContainerHighest
    val fill = MaterialTheme.colorScheme.primary
    val mark = MaterialTheme.colorScheme.onSurfaceVariant
    val sweep by animateFloatAsState((battery?.percent ?: 0) / 100f * 270f, label = "battery")
    Box(Modifier.fillMaxWidth().padding(top = 8.dp), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(196.dp)) {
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
                when {
                    battery == null -> "No battery found"
                    settings.paused -> "Alerts paused"
                    battery.pluggedIn -> "Charging"
                    else -> "On battery"
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun AlertCard(kind: AlertKind, config: AlertConfig, onChange: (AlertConfig) -> Unit) {
    val context = LocalContext.current
    Panel {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(12.dp).background(Color(config.color), CircleShape))
            Column(Modifier.weight(1f).padding(start = 12.dp)) {
                Text("${kind.label} alert", style = MaterialTheme.typography.titleMedium)
                Text(
                    if (kind == AlertKind.FULL) "Rings when charged to ${config.level}%"
                    else "Rings when down to ${config.level}%",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Switch(
                config.enabled, { onChange(config.copy(enabled = it)) },
                Modifier.semantics { contentDescription = "${kind.label} alert" },
            )
        }
        val range = kind.levels
        Slider(
            value = config.level.toFloat(),
            enabled = config.enabled,
            valueRange = range.first.toFloat()..range.last.toFloat(),
            steps = (range.last - range.first) / 5 - 1,
            onValueChange = {
                val level = (it / 5).roundToInt() * 5
                if (level != config.level) onChange(config.copy(level = level))
            },
            modifier = Modifier.semantics { contentDescription = "${kind.label} level" },
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilledTonalButton(
                enabled = config.hasOutput,
                onClick = { MonitorService.start(context, MonitorService.TEST, kind) },
            ) { Text("Test alarm") }
            TextButton(onClick = { AlarmActivity.preview(context, kind) }) { Text("Preview look") }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SectionRows(
    section: Section, kind: AlertKind, config: AlertConfig, resumes: Int, onChange: (AlertConfig) -> Unit,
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
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (effect in listOf(null) + ScreenEffect.entries) {
                    FilterChip(
                        selected = effect == config.effect,
                        // Speed and intensity were picked for the old effect.
                        onClick = {
                            if (effect != config.effect) onChange(config.copy(effect = effect, speed = 1f, intensity = 1f))
                        },
                        label = { Text(effect?.title ?: "None") },
                    )
                }
            }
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
            TextButton(onClick = { AlarmActivity.preview(context, kind) }) { Text("Preview look") }
            val allowed = remember(resumes) { Settings.canDrawOverlays(context) }
            if (config.effect != null && !allowed) {
                Text(
                    "A locked phone shows the effect already. To also see it while you use the phone, " +
                        "allow Display over other apps.",
                    style = MaterialTheme.typography.bodySmall,
                )
                FilledTonalButton(onClick = {
                    val app = Uri.parse("package:${context.packageName}")
                    runCatching { context.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, app)) }
                }) { Text("Allow") }
            }
        }
        Section.SOUND -> SoundRows(config, onChange)
    }
}

/** Says what will not work, with a button to the system setting that fixes it. */
@Composable
private fun Warnings(resumes: Int) {
    val context = LocalContext.current
    val app = Uri.parse("package:${context.packageName}")
    val notifications = context.getSystemService(NotificationManager::class.java)
    // `resumes` changes when the screen returns from system settings, which re-reads these.
    val blocked = remember(resumes) { !notifications.areNotificationsEnabled() }
    val noFullScreen = remember(resumes) { Build.VERSION.SDK_INT >= 34 && !notifications.canUseFullScreenIntent() }
    val quiet = remember(resumes) {
        val channel = notifications.getNotificationChannel(Alarm.CHANNEL)
        channel != null && channel.importance < NotificationManager.IMPORTANCE_HIGH
    }
    // Some devices lack a given settings page; fall back to the app's own page.
    fun open(intent: Intent) {
        runCatching { context.startActivity(intent) }.onFailure {
            runCatching { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)) }
        }
    }
    val optimised = remember(resumes) {
        !context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)
    }

    if (blocked) {
        Warning("Notifications are off, so you will not see alarms or their Snooze and Stop buttons.") {
            open(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            )
        }
    } else if (quiet) {
        Warning("The Alarms notification category is off or lowered, so alarms may not show on screen.") {
            open(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            )
        }
    }
    if (noFullScreen && Build.VERSION.SDK_INT >= 34) {
        Warning("Full-screen alarms are not allowed, so a locked phone only shows a notification.") {
            open(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app))
        }
    }
    if (optimised) {
        Warning("Some phones stop background apps. If alarms get missed, set Charge Alarm to unrestricted battery use.") {
            open(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }
}

@Composable
private fun Warning(text: String, fix: () -> Unit) {
    Panel(MaterialTheme.colorScheme.secondaryContainer) {
        Text(text, style = MaterialTheme.typography.bodyMedium)
        TextButton(onClick = fix) { Text("Open settings") }
    }
}

@Composable
private fun Panel(
    color: Color = MaterialTheme.colorScheme.surfaceContainer, content: @Composable ColumnScope.() -> Unit,
) {
    Card(
        Modifier.fillMaxWidth(), shape = RoundedCornerShape(24.dp),
        colors = CardDefaults.cardColors(containerColor = color),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
    }
}

@Composable
private fun SwitchRow(label: String, checked: Boolean, description: String = label, onChange: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f))
        Switch(checked, onChange, Modifier.semantics { contentDescription = description })
    }
}

@Composable
fun ChoiceRow(label: String, value: String, choices: List<Pair<String, () -> Unit>>) {
    var open by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f))
        Box {
            TextButton(onClick = { open = true }) { Text("$value ▾") }
            DropdownMenu(open, onDismissRequest = { open = false }) {
                for ((name, choose) in choices) {
                    DropdownMenuItem(text = { Text(name) }, onClick = { open = false; choose() })
                }
            }
        }
    }
}
