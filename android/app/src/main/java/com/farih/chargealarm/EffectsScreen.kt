package com.farih.chargealarm

import android.graphics.BitmapFactory
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.abs

private val CATEGORY_ORDER = listOf("Magic", "Weather", "Alert", "Retro")

private const val NONE = "NONE"      // the "No effect" card; every other card is a ScreenEffect key

private enum class Target(val label: String, val kinds: List<AlertKind>) {
    CHARGED("Charged", listOf(AlertKind.FULL)),
    LOW("Low", listOf(AlertKind.LOW)),
    BOTH("Both", AlertKind.entries),
}

/**
 * Browse the effects, open one to try it on the real alarm screen, then use it for an alert.
 * With [choosing], another tab sent the user here to pick one for that alert.
 */
@Composable
fun EffectsScreen(store: Store, choosing: AlertKind?, onDetail: (Boolean) -> Unit, onChosen: () -> Unit) {
    val context = LocalContext.current
    val (settings, update) = rememberSettings(store)
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    var filter by rememberSaveable { mutableStateOf("All") }
    val grid = rememberLazyGridState()      // kept here so closing an effect returns to the same place

    // Looked up when the app opens, and again each time this tab is shown.
    val published = Catalog.published
    LaunchedEffect(Unit) { withContext(Dispatchers.IO) { Catalog.refresh(context) } }

    fun use(kinds: List<AlertKind>, effect: ScreenEffect?, speed: Float, intensity: Float) {
        var next = settings
        for (kind in kinds) next = next.withEffect(kind, effect, speed, intensity)
        update(next)
        val where = if (kinds.size == 2 || Section.LOOK !in next.separate) "both alerts" else kinds.first().label
        Toast.makeText(context, "${effect?.title ?: "No effect"} is set for $where", Toast.LENGTH_SHORT).show()
    }

    BackHandler(open != null) { open = null }
    LaunchedEffect(open) { onDetail(open != null) }
    // An effect grows out of the grid when it opens, and shrinks back into it when it closes.
    AnimatedContent(
        open, label = "effect",
        transitionSpec = {
            val opening = targetState != null
            (fadeIn(tween(240)) + scaleIn(tween(320, easing = FastOutSlowInEasing), if (opening) 0.9f else 1.04f)) togetherWith
                (fadeOut(tween(140)) + scaleOut(tween(240), if (opening) 1.04f else 0.9f))
        },
    ) { shown ->
        val effect = shown?.let(Effects::find)
        if (shown != null && shown != NONE && effect == null) {
            // Not on this phone yet.
            EffectDownload(published.firstOrNull { it.id == shown }, onBack = { open = null })
        } else if (shown != null) {
            EffectDetail(
                effect, settings, choosing,
                onUse = { kinds, speed, intensity ->
                    use(kinds, effect, speed, intensity)
                    open = null
                    if (choosing != null) onChosen()
                },
                onBack = { open = null },
            )
        } else {
            EffectGrid(grid, settings, choosing, onChosen, published, filter, { filter = it }, { open = it })
        }
    }
}

private val topInsets @Composable get() =
    Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))

@Composable
private fun EffectGrid(
    state: LazyGridState, settings: AppSettings, choosing: AlertKind?, onCancel: () -> Unit, published: List<CatalogEntry>,
    filter: String, onFilter: (String) -> Unit, onOpen: (String) -> Unit,
) {
    val effects = Effects.all
    val new = published.filter { entry -> effects.none { it.shader == entry.id } }
    val categories = remember(effects, new) {
        val found = (effects.map { it.category } + new.map { it.category }).distinct()
        // The familiar groups first, in this order; anything a new effect adds comes after.
        listOf("All") + CATEGORY_ORDER.filter { it in found } + found.filter { it !in CATEGORY_ORDER }
    }
    val updates = Catalog.updates
    val list = effects.filter { filter == "All" || it.category == filter }
    LazyVerticalGrid(
        GridCells.Fixed(2),
        topInsets.fillMaxSize(),
        state,
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Effects", style = MaterialTheme.typography.headlineSmall)
                if (choosing != null) {
                    Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.secondaryContainer) {
                        Row(Modifier.padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                if (Section.LOOK in settings.separate) "Pick one for the ${choosing.label} alert"
                                else "Pick one for both alerts",
                                Modifier.weight(1f),
                            )
                            TextButton(onClick = onCancel) { Text("Cancel") }
                        }
                    }
                }
                if (updates.isNotEmpty()) {
                    UpdateBar(
                        updates, if (updates.size == 1) "Update for ${updates[0].title}" else "${updates.size} updates available",
                        if (updates.size == 1) "Update" else "Update all",
                    )
                }
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    for (category in categories) {
                        FilterChip(selected = filter == category, onClick = { onFilter(category) }, label = { Text(category) })
                    }
                }
            }
        }
        val kind = choosing ?: AlertKind.FULL
        if (filter == "All") item { EffectCard(null, settings, kind) { onOpen(NONE) } }
        items(new.filter { filter == "All" || it.category == filter }) { entry -> NewCard(entry) { onOpen(entry.id) } }
        items(list) { effect -> EffectCard(effect, settings, kind, updates.any { it.id == effect.shader }) { onOpen(effect.key) } }
    }
}

@Composable
private fun EffectCard(effect: ScreenEffect?, settings: AppSettings, kind: AlertKind, update: Boolean = false, onClick: () -> Unit) {
    // The alerts that use this effect right now.
    val using = AlertKind.entries.filter { settings[it].effect == effect }
    // The picture is the card: nothing around it competes with the effect.
    Column(Modifier.clip(RoundedCornerShape(24.dp)).clickable(onClick = onClick)) {
        Box(Modifier.clip(RoundedCornerShape(24.dp))) {
            MiniAlarm(effect, settings[kind], Modifier.fillMaxWidth().aspectRatio(0.62f))
            Row(Modifier.padding(10.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (user in using) {
                    val low = user == AlertKind.LOW
                    Tag(user.label, if (low) MaterialTheme.colorScheme.tertiaryContainer else MaterialTheme.colorScheme.primaryContainer)
                }
                if (update) Tag("Update", MaterialTheme.colorScheme.primary)
            }
        }
        Text(
            effect?.title ?: "No effect", Modifier.padding(start = 6.dp, top = 8.dp, bottom = 10.dp),
            style = MaterialTheme.typography.titleSmall, maxLines = 1,
        )
    }
}

/** A published effect that is not on this phone yet: its picture, marked New. */
@Composable
private fun NewCard(entry: CatalogEntry, onClick: () -> Unit) {
    val context = LocalContext.current
    val picture by produceState<ImageBitmap?>(null, entry.id, entry.version) {
        value = withContext(Dispatchers.IO) {
            Catalog.thumb(context, entry)?.let { BitmapFactory.decodeFile(it.path)?.asImageBitmap() }
        }
    }
    Column(Modifier.clip(RoundedCornerShape(24.dp)).clickable(onClick = onClick)) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(0.62f).clip(RoundedCornerShape(24.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHighest),
        ) {
            picture?.let { Image(it, contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
            Tag("New", MaterialTheme.colorScheme.primaryContainer, Modifier.padding(10.dp))
        }
        Text(
            entry.title, Modifier.padding(start = 6.dp, top = 8.dp, bottom = 10.dp),
            style = MaterialTheme.typography.titleSmall, maxLines = 1,
        )
    }
}

/** A small label on an effect's picture. */
@Composable
private fun Tag(text: String, color: Color, modifier: Modifier = Modifier) {
    Surface(modifier, shape = RoundedCornerShape(8.dp), color = color) {
        Text(text, Modifier.padding(horizontal = 8.dp, vertical = 4.dp), style = MaterialTheme.typography.labelMedium)
    }
}

/** Offers newer versions of effects on this phone. It goes away by itself once they are installed. */
@Composable
private fun UpdateBar(entries: List<CatalogEntry>, text: String, button: String) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.secondaryContainer) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(start = 16.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                if (busy) "Updating" else if (failed) "Could not update. Check your connection." else text,
                Modifier.weight(1f),
            )
            if (busy) {
                CircularProgressIndicator(Modifier.padding(end = 12.dp).size(24.dp), strokeWidth = 3.dp)
            } else {
                TextButton(onClick = {
                    busy = true
                    scope.launch {
                        failed = withContext(Dispatchers.IO) { entries.count { Catalog.install(context, it) == null } } > 0
                        busy = false
                    }
                }) { Text(if (failed) "Retry" else button) }
            }
        }
    }
}

/** Fetches an effect before its page can show it. */
@Composable
private fun EffectDownload(entry: CatalogEntry?, onBack: () -> Unit) {
    val context = LocalContext.current
    var attempt by remember { mutableStateOf(0) }
    var failed by remember { mutableStateOf(false) }
    // A finished download adds the effect to the list, and the page replaces this one by itself.
    LaunchedEffect(entry?.id, attempt) {
        failed = false
        failed = entry == null || withContext(Dispatchers.IO) { Catalog.install(context, entry) } == null
    }
    Column(topInsets.fillMaxSize()) {
        Row(Modifier.padding(horizontal = 4.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") }
            Text(entry?.title.orEmpty(), style = MaterialTheme.typography.titleLarge)
        }
        Column(
            Modifier.fillMaxSize().padding(32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (failed) {
                Text("Could not download. Check your connection.", textAlign = TextAlign.Center)
                Button(onClick = { attempt++ }) { Text("Retry") }
            } else {
                CircularProgressIndicator()
                Text("Downloading")
            }
        }
    }
}

/** A still, small copy of [AlarmFace]: what the screen looks like when this effect rings. */
@Composable
private fun MiniAlarm(effect: ScreenEffect?, config: AlertConfig, modifier: Modifier) {
    val shadow = TextStyle(shadow = Shadow(Color(0xB0000000), Offset(0f, 1f), 8f))
    // Only a picture of an alarm, so a screen reader gets the card's name and not these words.
    Box(modifier.background(Color(config.color)).clearAndSetSemantics {}) {
        if (effect != null) {
            EffectPicture(effect, Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Color(0x30000000)))
            if (effect.dimCenter) {
                Box(Modifier.fillMaxSize().background(Brush.radialGradient(listOf(Color(0x90000000), Color.Transparent))))
            }
        }
        Column(
            Modifier.align(Alignment.Center).padding(horizontal = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("${config.level}%", color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Light, style = shadow)
            Text(
                config.filled(config.title, config.level), color = Color.White, fontSize = 12.sp, lineHeight = 15.sp,
                fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 2, style = shadow,
            )
        }
        // Stand-ins for Snooze and Stop.
        Column(Modifier.align(Alignment.BottomCenter).padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            for (color in listOf(Color.White, Color(0x73000000))) {
                Box(Modifier.fillMaxWidth().height(16.dp).background(color, CircleShape))
            }
        }
    }
}

/** A real render of the effect, made by tools/effects/thumbs.mjs. Without one the card shows the name. */
@Composable
fun EffectPicture(chosen: ScreenEffect?, modifier: Modifier) {
    val context = LocalContext.current
    val effect = chosen?.let { Effects.find(it.key) ?: it }     // it may have been updated since it was chosen
    val picture = remember(effect, effect?.version) {
        effect?.let {
            runCatching {
                val file = it.source?.resolveSibling("thumb.jpg")
                (file?.inputStream() ?: context.assets.open("thumbs/${it.shader}.jpg"))
                    .use(BitmapFactory::decodeStream)?.asImageBitmap()
            }.getOrNull()
        }
    }
    if (picture != null) {
        Image(picture, contentDescription = effect?.title, modifier = modifier, contentScale = ContentScale.Crop)
    } else {
        Box(modifier.background(MaterialTheme.colorScheme.surfaceContainerHighest), contentAlignment = Alignment.Center) {
            if (effect != null) Text(effect.title, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun EffectDetail(
    effect: ScreenEffect?,
    settings: AppSettings,
    choosing: AlertKind?,
    onUse: (List<AlertKind>, Float, Float) -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val shared = Section.LOOK !in settings.separate
    // Start on the alerts that already use this effect, so "Use" does not change another one by surprise.
    var picked by rememberSaveable(effect) {
        val using = choosing?.let(::listOf) ?: AlertKind.entries.filter { settings[it].effect == effect }
        mutableStateOf(Target.entries.firstOrNull { it.kinds == using } ?: Target.CHARGED)
    }
    val target = if (shared) Target.BOTH else picked
    val kind = if (target == Target.LOW) AlertKind.LOW else AlertKind.FULL

    // Until a slider is moved, it shows what the chosen alert already uses for this effect.
    var newSpeed by rememberSaveable(effect) { mutableStateOf<Float?>(null) }
    var newIntensity by rememberSaveable(effect) { mutableStateOf<Float?>(null) }
    val saved = settings[kind].takeIf { it.effect == effect }
    val speed = newSpeed ?: saved?.speed ?: 1f
    val intensity = newIntensity ?: saved?.intensity ?: 1f
    val config = settings[kind].copy(effect = effect, speed = speed, intensity = intensity)
    var failed by remember(effect?.key, effect?.version) { mutableStateOf(false) }

    Column(topInsets.fillMaxSize()) {
        Row(Modifier.padding(horizontal = 4.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") }
            Text(effect?.title ?: "No effect", style = MaterialTheme.typography.titleLarge)
        }
        BoxWithConstraints(Modifier.weight(1f)) {
            // The preview takes what the choices below it leave, so most phones need no scrolling here.
            val previewHeight = (maxHeight - if (effect == null) 16.dp else 136.dp).coerceAtLeast(300.dp)
            Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
                // The same screen the alarm shows, so what you see here is what rings.
                Box(Modifier.fillMaxWidth().height(previewHeight).clip(RoundedCornerShape(28.dp))) {
                    AlarmFace(
                        config, kind, settings[kind].level, settings.snoozeMinutes,
                        onSnooze = {}, onStop = {}, compact = true, onEffectFailed = { failed = true },
                    )
                }
                if (failed) {
                    Spacer(Modifier.height(12.dp))
                    Text("This effect does not run on this phone.", color = MaterialTheme.colorScheme.error)
                }
                if (effect != null) {
                    Spacer(Modifier.height(12.dp))
                    PresetRow("Speed", SPEEDS, speed) { newSpeed = it }
                    PresetRow("Intensity", INTENSITIES, intensity) { newIntensity = it }
                }
            }
        }
        // Always in reach, however long the page above gets.
        Surface(color = MaterialTheme.colorScheme.surfaceContainer, shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)) {
            Column(Modifier.padding(horizontal = 20.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Catalog.updates.firstOrNull { it.id == effect?.shader }?.let { UpdateBar(listOf(it), "New version available", "Update") }
                if (shared) {
                    Text("Both alerts share one look", style = MaterialTheme.typography.bodyMedium)
                } else {
                    Text("Use for", style = MaterialTheme.typography.labelLarge)
                    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                        Target.entries.forEachIndexed { index, item ->
                            SegmentedButton(
                                selected = item == target, onClick = { picked = item },
                                shape = SegmentedButtonDefaults.itemShape(index, Target.entries.size),
                            ) { Text(item.label) }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    // Rings for real with what is on screen now, without saving it.
                    OutlinedButton(
                        onClick = { MonitorService.test(context, kind, Trial(effect, speed, intensity)) },
                        modifier = Modifier.height(48.dp),
                    ) { Text("Test") }
                    Button(
                        onClick = { onUse(target.kinds, speed, intensity) },
                        modifier = Modifier.weight(1f).height(48.dp),
                    ) { Text("Use this effect") }
                }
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
