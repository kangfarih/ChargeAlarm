package com.farih.chargealarm

import android.os.Build
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import kotlin.math.abs
import org.json.JSONObject

/**
 * One effect: a [preview] that always stays in view, [controls] that scroll on their own below it (beside it on a phone
 * held sideways), and one row of [actions]. [end] is what stands at the end of the title bar.
 */
@Composable
fun EffectPage(
    title: String, subtitle: String?, onBack: () -> Unit, end: @Composable () -> Unit, preview: @Composable BoxScope.() -> Unit,
    controls: (@Composable ColumnScope.() -> Unit)? = null, actions: @Composable ColumnScope.() -> Unit,
) {
    @Composable
    fun Picture(modifier: Modifier) = Box(modifier.padding(horizontal = 20.dp).clip(RoundedCornerShape(28.dp))) { preview() }

    @Composable
    fun Controls(modifier: Modifier) {
        if (controls != null) {
            Column(
                // The gap above stays while scrolling, so the controls never touch the preview.
                modifier.padding(top = 8.dp).verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 12.dp),
                content = controls,
            )
        }
    }

    @Composable
    fun Actions(shape: Shape) = Surface(color = MaterialTheme.colorScheme.surfaceContainer, shape = shape) {
        Column(
            // The tabs are hidden on this page, so it keeps clear of the phone's own bar itself.
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars.only(WindowInsetsSides.Bottom))
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp), content = actions,
        )
    }

    Column(topInsets.fillMaxSize()) {
        Row(Modifier.padding(horizontal = 4.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") }
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (subtitle != null) {
                    Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            end()
        }
        BoxWithConstraints(Modifier.weight(1f)) {
            if (maxWidth > maxHeight && maxWidth >= 560.dp) {
                Row {
                    Picture(Modifier.weight(1f).fillMaxHeight().padding(bottom = 16.dp))
                    Column(Modifier.weight(1f)) {
                        Controls(Modifier.weight(1f))
                        Actions(RoundedCornerShape(topStart = 24.dp))
                    }
                }
            } else {
                // The controls take what they need, up to half. The preview gets the rest.
                val most = maxHeight * 0.44f
                Column {
                    Picture(Modifier.weight(1f).fillMaxWidth())
                    Controls(Modifier.heightIn(max = most))
                    if (controls == null) Spacer(Modifier.height(16.dp))
                    Actions(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                }
            }
        }
    }
}

/** Where someone was going when the page asked about unsaved changes. */
private enum class Leaving { BACK, CHANGE }

/**
 * An effect that is on this phone. From the list it can be tried and then used for an alert. With [editing], it is the one that
 * alert uses now, and [onSave] keeps the changes; until then they are only on this page.
 */
@Composable
fun EffectDetail(
    effect: ScreenEffect,
    settings: AppSettings,
    choosing: AlertKind?,
    editing: AlertKind?,
    onSave: (List<AlertKind>, Float, Float, Tuning) -> Unit,
    onChange: (AlertKind) -> Unit,
    onBack: () -> Unit,
) {
    val shared = Section.LOOK !in settings.separate
    // Which alerts get the effect, when that is already clear. Null means the user is asked.
    val known = if (shared) AlertKind.entries else (editing ?: choosing)?.let(::listOf)
    // The preview shows that alert, or the one that uses this effect now.
    val kind = editing ?: choosing ?: AlertKind.entries.firstOrNull { settings[it].playing == effect } ?: AlertKind.FULL

    // Until a control is moved, it shows what that alert already uses for this effect.
    var newSpeed by rememberSaveable(effect) { mutableStateOf<Float?>(null) }
    var newIntensity by rememberSaveable(effect) { mutableStateOf<Float?>(null) }
    var newTuning by rememberSaveable(effect, saver = TuningSaver) { mutableStateOf<Tuning?>(null) }
    val saved = settings[kind].takeIf { it.effect == effect }
    val savedSpeed = saved?.speed ?: 1f
    val savedIntensity = saved?.intensity ?: 1f
    val savedTuning = saved?.tuning ?: Tuning()
    val speed = newSpeed ?: savedSpeed
    val intensity = newIntensity ?: savedIntensity
    val tuning = newTuning ?: savedTuning
    val changed = speed != savedSpeed || intensity != savedIntensity || !effect.sameLook(tuning, savedTuning)
    val isDefault = speed == 1f && intensity == 1f && effect.sameLook(tuning, Tuning())

    fun discard() {
        newSpeed = null
        newIntensity = null
        newTuning = null
    }

    fun useDefaults() {
        newSpeed = 1f
        newIntensity = 1f
        newTuning = Tuning()
    }

    fun save(kinds: List<AlertKind>) {
        onSave(kinds, speed, intensity, tuning)
        discard()       // what was changed is now what is saved
    }

    var picking by rememberSaveable { mutableStateOf(false) }
    var asking by rememberSaveable { mutableStateOf<Leaving?>(null) }
    fun go(to: Leaving) = if (to == Leaving.BACK) onBack() else onChange(kind)
    fun leave(to: Leaving) = if (editing != null && changed) asking = to else go(to)
    BackHandler(editing != null) { leave(Leaving.BACK) }

    val config = settings[kind].copy(effect = effect, effectOn = true, speed = speed, intensity = intensity, tuning = tuning)
    var failed by remember(effect.key, effect.version) { mutableStateOf(false) }
    var full by rememberSaveable { mutableStateOf(false) }

    EffectPage(
        effect.title, editing?.let { if (shared) "Both alerts" else "${it.label} alert" }, onBack = { leave(Leaving.BACK) },
        end = {
            if (editing != null) TextButton(onClick = { leave(Leaving.CHANGE) }) { Text("Change") }
            else if (Likes.available) LikeButton(effect.shader)
        },
        preview = {
            // One drawing at a time: this one stops while the full screen one plays.
            if (full) Box(Modifier.fillMaxSize().background(Color(config.color)))
            else AlarmFace(config, kind, settings[kind].level, compact = true, onEffectFailed = { failed = true })
            Box(
                Modifier.align(Alignment.BottomEnd).padding(10.dp).size(48.dp).clip(CircleShape).background(ON_EFFECT)
                    .clickable(role = Role.Button) { full = true },
                contentAlignment = Alignment.Center,
            ) { Icon(LineIcon.FullScreen.normal, contentDescription = "Full screen", tint = Color.White) }
        },
        controls = {
            if (failed) {
                Text("This effect does not run on this phone.", color = MaterialTheme.colorScheme.error)
                Spacer(Modifier.height(12.dp))
            }
            PresetRow("Speed", SPEEDS, speed) { newSpeed = it }
            PresetRow("Intensity", INTENSITIES, intensity) { newIntensity = it }
            EffectControls(effect, tuning) { newTuning = it }
            if (editing == null) TextButton(onClick = ::useDefaults, enabled = !isDefault) { Text("Default") }
        },
    ) {
        Catalog.updates.firstOrNull { it.id == effect.shader }?.let { UpdateBar(listOf(it), "New version available", "Update") }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (editing != null) {
                val narrow = PaddingValues(horizontal = 16.dp)
                OutlinedButton(::useDefaults, Modifier.heightIn(min = 48.dp), enabled = !isDefault, contentPadding = narrow) { Text("Default") }
                OutlinedButton(::discard, Modifier.heightIn(min = 48.dp), enabled = changed, contentPadding = narrow) { Text("Discard") }
                Button({ save(known.orEmpty()) }, Modifier.weight(1f).heightIn(min = 48.dp), enabled = changed) { Text("Save") }
            } else {
                Button({ if (known != null) save(known) else picking = true }, Modifier.weight(1f).heightIn(min = 48.dp)) {
                    Text(if (shared) "Use for both alerts" else if (choosing != null) "Use for ${choosing.label}" else "Use this effect")
                }
            }
        }
    }

    if (full) FullScreen(config, kind, settings, onFailed = { failed = true }) { full = false }
    if (picking) {
        AlertPicker(effect, settings, onClose = { picking = false }) {
            picking = false
            save(it)
        }
    }
    asking?.let { to ->
        AlertDialog(
            onDismissRequest = { asking = null },
            title = { Text("Save changes?") },
            text = { Text("You changed ${effect.title} for ${if (shared) "both alerts" else "the ${kind.label} alert"}.") },
            confirmButton = {
                Button(onClick = {
                    asking = null
                    save(known.orEmpty())
                    go(to)
                }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { asking = null }) { Text("Cancel") }
                TextButton(onClick = {
                    asking = null
                    discard()
                    go(to)
                }) { Text("Discard") }
            },
        )
    }
}

/** True when both set the effect's controls to the same values. A control nobody touched has the author's value. */
private fun ScreenEffect.sameLook(a: Tuning, b: Tuning) =
    (detail == null || a.detail == b.detail) && controls.all { it.fit(a.values[it.name]) == it.fit(b.values[it.name]) }

/** Asks which alerts get [effect], and says when each one rings and what it would lose. A tap on a row is the answer. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AlertPicker(effect: ScreenEffect, settings: AppSettings, onClose: () -> Unit, onPick: (List<AlertKind>) -> Unit) {
    @Composable
    fun Choice(title: String, about: String?, note: String, kinds: List<AlertKind>) = Column(
        Modifier.fillMaxWidth().clickable(role = Role.Button) { onPick(kinds) }.padding(horizontal = 24.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium)
        if (about != null) Text(about, style = MaterialTheme.typography.bodyMedium)
        Text(note, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }

    val now = AlertKind.entries.associateWith { settings[it].playing }
    // Opens to its full height: every choice must be in view.
    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
            Text(
                "Use ${effect.title} for", Modifier.padding(start = 24.dp, end = 24.dp, bottom = 8.dp),
                style = MaterialTheme.typography.titleLarge,
            )
            for ((kind, playing) in now) {
                val note = if (playing == effect) "Uses this now" else "Now: ${playing?.title ?: "Effect off"}"
                val rings = "Rings at ${settings[kind].level}%"
                Choice(kind.label, if (settings[kind].enabled) rings else "$rings, turned off now", note, listOf(kind))
            }
            Choice("Both alerts", null, if (now.values.all { it == effect }) "Both use this now" else "Replaces both", AlertKind.entries)
        }
    }
}

/** The dark circle behind a button that stands on an effect. */
private val ON_EFFECT = Color(0x99000000)

/** The whole alarm screen without its sound, over everything. A tap hides the words, to see only the effect. */
@Composable
private fun FullScreen(config: AlertConfig, kind: AlertKind, settings: AppSettings, onFailed: () -> Unit, onClose: () -> Unit) {
    var words by rememberSaveable { mutableStateOf(true) }
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val view = LocalView.current
        SideEffect {
            val window = (view.parent as? DialogWindowProvider)?.window ?: return@SideEffect
            window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
            window.setDimAmount(0f)
            // Without this, Android paints black behind the phone's bars.
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
            @Suppress("DEPRECATION")
            window.statusBarColor = android.graphics.Color.TRANSPARENT
            @Suppress("DEPRECATION")
            window.navigationBarColor = android.graphics.Color.TRANSPARENT
            if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
            if (Build.VERSION.SDK_INT >= 30) window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            }
            // White clock and battery, as over the real alarm.
            WindowCompat.getInsetsController(window, view).run {
                isAppearanceLightStatusBars = false
                isAppearanceLightNavigationBars = false
            }
        }
        Box(Modifier.fillMaxSize()) {
            // Its buttons do nothing here, so a screen reader gets one description instead.
            Box(Modifier.fillMaxSize().clearAndSetSemantics { contentDescription = "${config.effect?.title} as the ${kind.label} alarm" }) {
                AlarmFace(
                    config, kind, settings[kind].level, snoozeMinutes = settings.snoozeMinutes, compact = !words, onEffectFailed = onFailed,
                )
            }
            Box(
                Modifier.fillMaxSize().clickable(
                    remember { MutableInteractionSource() }, indication = null,
                    onClickLabel = if (words) "Hide the words" else "Show the words",
                ) { words = !words },
            )
            Box(
                Modifier.align(Alignment.TopEnd).safeDrawingPadding().padding(12.dp).size(48.dp).clip(CircleShape)
                    .background(ON_EFFECT).clickable(role = Role.Button, onClick = onClose),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Filled.Close, contentDescription = "Close full screen", tint = Color.White) }
        }
    }
}

/** A choice of settings survives turning the phone, like the sliders above it. */
private val TuningSaver = Saver<MutableState<Tuning?>, String>(
    save = { it.value?.toJson()?.toString().orEmpty() },
    restore = { mutableStateOf(if (it.isEmpty()) null else Tuning.read(JSONObject(it))) },
)

/** The controls the effect's author declared in its code, starting at the author's values. */
@Composable
private fun EffectControls(effect: ScreenEffect, tuning: Tuning, onChange: (Tuning) -> Unit) {
    val detail = effect.detail
    if (effect.controls.isEmpty() && detail == null) return
    Spacer(Modifier.height(4.dp))
    if (detail != null) {
        val names = listOf("Auto") + detail.levels
        ChipRow("Detail", names, tuning.detail + 1) { onChange(tuning.copy(detail = it - 1)) }
        if (tuning.detail == Tuning.AUTO) {
            Text(
                "Starts at ${detail.levels[detail.default.coerceIn(0, detail.levels.size - 1)]} and goes lighter if this phone is slow.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
    for (control in effect.controls) {
        val value = control.fit(tuning.values[control.name])
        fun set(next: List<Float>) = onChange(tuning.with(control.name, next))
        when (control.type) {
            "bool" -> SwitchRow(control.label, value[0] >= 0.5f) { set(listOf(if (it) 1f else 0f)) }
            "choice" -> ChipRow(control.label, control.options, value[0].toInt()) { set(listOf(it.toFloat())) }
            "vec2" -> {
                Text(control.label, Modifier.padding(top = 8.dp))
                ControlSlider("Across", control, value[0]) { set(listOf(it, value[1])) }
                ControlSlider("Up and down", control, value[1]) { set(listOf(value[0], it)) }
            }
            "color" -> {
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(control.label, Modifier.weight(1f))
                    Box(
                        Modifier.size(24.dp).clip(RoundedCornerShape(6.dp))
                            .background(Color(value[0], value[1], value[2])),
                    )
                }
                val whole = EffectControl(control.name, control.label, "float", 0f, 1f, 0.01f, listOf(0f))
                listOf("Red", "Green", "Blue").forEachIndexed { i, name ->
                    ControlSlider(name, whole, value[i]) { v -> set(value.toMutableList().also { it[i] = v }) }
                }
            }
            else -> ControlSlider(control.label, control, value[0]) { set(listOf(it)) }
        }
    }
}

@Composable
private fun ControlSlider(label: String, control: EffectControl, value: Float, onChange: (Float) -> Unit) {
    val span = control.max - control.min
    // Snap to the author's step when there are few enough of them to feel like steps.
    val count = if (control.step > 0f) Math.round(span / control.step) else 0
    val steps = if (count in 2..100) count - 1 else 0
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
        Text(shown(value, control.step), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    SlimSlider(
        value, onChange, Modifier.fillMaxWidth().semantics { contentDescription = label },
        valueRange = control.min..control.max, steps = steps,
    )
}

private fun shown(value: Float, step: Float): String {
    val places = when { step >= 1f -> 0; step >= 0.1f -> 1; else -> 2 }
    return "%.${places}f".format(value)
}

/** One choice from a few, on chips that scroll sideways when there are many. */
@Composable
private fun ChipRow(label: String, choices: List<String>, selected: Int, onChange: (Int) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Text(label)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            choices.forEachIndexed { i, name ->
                FilterChip(
                    selected = i == selected, onClick = { onChange(i) }, label = { Text(name) },
                    modifier = Modifier.semantics { contentDescription = "$label $name" },
                )
            }
        }
    }
}

private val SPEEDS = listOf("Slow" to 0.5f, "Normal" to 1f, "Fast" to 2f)
private val INTENSITIES = listOf("Soft" to 0.4f, "Medium" to 0.7f, "Full" to 1f)

/** A few named choices. A saved value between two of them shows as the nearest, and stays until one is tapped. */
@Composable
private fun PresetRow(label: String, choices: List<Pair<String, Float>>, value: Float, onChange: (Float) -> Unit) {
    val nearest = choices.minBy { abs(it.second - value) }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (choice in choices) {
                FilterChip(
                    selected = choice == nearest, onClick = { onChange(choice.second) }, label = { Text(choice.first) },
                    modifier = Modifier.semantics { contentDescription = "$label ${choice.first}" },
                )
            }
        }
    }
}
