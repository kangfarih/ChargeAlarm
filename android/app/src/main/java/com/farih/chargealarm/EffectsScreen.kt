package com.farih.chargealarm

import android.graphics.BitmapFactory
import android.icu.text.CompactDecimalFormat
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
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
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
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
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Locale
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Ways to sort all effects. The other chips are categories. */
private const val FOR_YOU = "For you"
private const val POPULAR = "Popular"
private const val RANDOM = "Random"
private const val ALL = "All"
private val SORTS = listOf(FOR_YOU, POPULAR, RANDOM, ALL)
private val PINK = Color(0xFFEC4899)

private val CATEGORY_ORDER = listOf("Magic", "Weather", "Alert", "Retro")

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
    var filter by rememberSaveable { mutableStateOf(FOR_YOU) }
    var shuffle by rememberSaveable { mutableStateOf(kotlin.random.Random.nextInt()) }
    val grid = rememberLazyGridState()      // kept here so closing an effect returns to the same place

    // Looked up when the app opens, and again each time this tab is shown.
    val published = Catalog.published
    LaunchedEffect(Unit) { withContext(Dispatchers.IO) { Catalog.refresh(context) } }
    LaunchedEffect(Unit) { withContext(Dispatchers.IO) { Likes.refresh(context) } }

    val installed = Effects.all
    val items = published.filter { entry -> installed.none { it.shader == entry.id } }.map { EffectItem(it.id, it.category, entry = it) } +
        installed.map { EffectItem(it.shader, it.category, effect = it) }
    // Kept while this tab is open, so nothing moves away under the finger after a like or a download.
    val order = remember(filter, shuffle, items.map { it.id }.toSet(), Likes.counts.isEmpty()) {
        when (filter) {
            FOR_YOU -> recommended(items, settings, Likes.mine, Likes.counts)
            POPULAR -> items.sortedByDescending { Likes.counts[it.id] ?: 0 }
            RANDOM -> items.sortedBy { it.id }.shuffled(kotlin.random.Random(shuffle))
            ALL -> items
            else -> items.filter { it.category == filter }
        }.map { it.id }
    }
    val shownItems = order.mapNotNull { id -> items.firstOrNull { it.id == id } }

    fun use(kinds: List<AlertKind>, effect: ScreenEffect, speed: Float, intensity: Float, tuning: Tuning) {
        var next = settings
        for (kind in kinds) next = next.withEffect(kind, effect, speed, intensity, tuning)
        update(next)
        val where = if (kinds.size == 2 || Section.LOOK !in next.separate) "both alerts" else kinds.first().label
        Toast.makeText(context, "${effect.title} is set for $where", Toast.LENGTH_SHORT).show()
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
        if (shown != null && effect == null) {
            // Not on this phone yet. A finished download adds it to the list, and its own page replaces this one.
            EffectDownload(published.firstOrNull { it.id == shown }, settings[choosing ?: AlertKind.FULL], onBack = { open = null })
        } else if (effect != null) {
            EffectDetail(
                effect, settings, choosing,
                onUse = { kinds, speed, intensity, tuning ->
                    use(kinds, effect, speed, intensity, tuning)
                    open = null
                    if (choosing != null) onChosen()
                },
                onBack = { open = null },
            )
        } else {
            EffectGrid(
                grid, settings, choosing, onChosen, items.map { it.category }.distinct(), shownItems, filter,
                onFilter = {
                    if (it == RANDOM) shuffle++      // a new order each time
                    filter = it
                },
                onOpen = { open = it },
            )
        }
    }
}

private val topInsets @Composable get() =
    Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))

@Composable
private fun EffectGrid(
    state: LazyGridState, settings: AppSettings, choosing: AlertKind?, onCancel: () -> Unit, found: List<String>, items: List<EffectItem>,
    filter: String, onFilter: (String) -> Unit, onOpen: (String) -> Unit,
) {
    // The familiar groups first, in this order; anything a new effect adds comes after.
    // Without any likes yet there is nothing to sort by.
    val chips = SORTS.filter { it != POPULAR || Likes.counts.isNotEmpty() } + CATEGORY_ORDER.filter { it in found } + found.filter { it !in CATEGORY_ORDER }
    val updates = Catalog.updates
    LazyVerticalGrid(
        GridCells.Fixed(2),
        topInsets.fillMaxSize(),
        state,
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "top", span = { GridItemSpan(maxLineSpan) }) {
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
                    for (category in chips) {
                        FilterChip(selected = filter == category, onClick = { onFilter(category) }, label = { Text(category) })
                    }
                }
            }
        }
        val kind = choosing ?: AlertKind.FULL
        items(items, key = { it.id }) { item ->
            if (item.effect != null) {
                EffectCard(item.effect, settings, kind, updates.any { it.id == item.id }) { onOpen(item.effect.key) }
            } else if (item.entry != null) {
                NewCard(item.entry, settings[kind]) { onOpen(item.id) }
            }
        }
    }
}

@Composable
private fun EffectCard(effect: ScreenEffect, settings: AppSettings, kind: AlertKind, update: Boolean, onClick: () -> Unit) {
    // The alerts that use this effect right now.
    val using = AlertKind.entries.filter { settings[it].playing == effect }
    // The picture is the card: nothing around it competes with the effect.
    Column(Modifier.clip(RoundedCornerShape(24.dp)).clickable(onClick = onClick)) {
        Box(Modifier.clip(RoundedCornerShape(24.dp))) {
            MiniAlarm(settings[kind], effect.dimCenter) { EffectPicture(effect, Modifier.fillMaxSize()) }
            Row(Modifier.padding(10.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (user in using) {
                    val low = user == AlertKind.LOW
                    Tag(user.label, if (low) MaterialTheme.colorScheme.tertiaryContainer else MaterialTheme.colorScheme.primaryContainer)
                }
                if (update) Tag("Update", MaterialTheme.colorScheme.primary)
            }
        }
        CardTitle(effect.title, effect.shader)
    }
}

@Composable
private fun CardTitle(title: String, id: String) {
    Row(Modifier.padding(start = 6.dp, end = 6.dp, top = 8.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Hearts(id, 16.dp)
    }
}

/** A heart with the number of likes, filled when this phone likes the effect. */
@Composable
private fun Hearts(id: String, size: Dp) {
    val liked = id in Likes.mine
    val count = Likes.counts[id] ?: 0
    if (!Likes.available && count == 0) return      // an empty heart would look like a button
    Row(
        Modifier.clearAndSetSemantics { contentDescription = if (count == 1) "1 like" else "$count likes" },
        Arrangement.spacedBy(4.dp), Alignment.CenterVertically,
    ) {
        Icon(if (liked) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder, contentDescription = null, Modifier.size(size), PINK)
        if (count > 0) Text(short(count), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** 950, then 1.2K. */
private fun short(count: Int): String =
    CompactDecimalFormat.getInstance(Locale.getDefault(), CompactDecimalFormat.CompactStyle.SHORT).format(count)

/** Likes an effect, or takes the like back. */
@Composable
private fun LikeButton(id: String) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember(id) { mutableStateOf(false) }
    val liked = id in Likes.mine
    val scale by animateFloatAsState(if (busy) 0.8f else 1f, spring(Spring.DampingRatioMediumBouncy), label = "heart")
    Box(
        Modifier.clip(RoundedCornerShape(24.dp))
            .toggleable(liked, enabled = !busy, role = Role.Switch) { on ->
                busy = true
                scope.launch {
                    val problem = withContext(Dispatchers.IO) { Likes.set(context, id, on) }
                    busy = false
                    if (problem != null) Toast.makeText(context, problem, Toast.LENGTH_LONG).show()
                }
            }
            .semantics { contentDescription = "Like" }
            .heightIn(min = 48.dp).widthIn(min = 48.dp).padding(horizontal = 12.dp).scale(scale),
        contentAlignment = Alignment.Center,
    ) { Hearts(id, 26.dp) }
}

/** A published effect that is not on this phone yet: its picture, marked New. */
@Composable
private fun NewCard(entry: CatalogEntry, config: AlertConfig, onClick: () -> Unit) {
    Column(Modifier.clip(RoundedCornerShape(24.dp)).clickable(onClick = onClick)) {
        Box(Modifier.clip(RoundedCornerShape(24.dp))) {
            MiniAlarm(config, entry.dimCenter) { OnlinePicture(entry) }
            Tag("New", MaterialTheme.colorScheme.primaryContainer, Modifier.padding(10.dp))
        }
        CardTitle(entry.title, entry.id)
    }
}

/** The picture of an effect that is not on this phone. */
@Composable
private fun OnlinePicture(entry: CatalogEntry) {
    val context = LocalContext.current
    val picture by produceState<ImageBitmap?>(null, entry.id, entry.version) {
        value = withContext(Dispatchers.IO) {
            Catalog.thumb(context, entry)?.let { BitmapFactory.decodeFile(it.path)?.asImageBitmap() }
        }
    }
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceContainerHighest)) {
        picture?.let { Image(it, contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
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

/** An effect that is not on this phone yet: its picture, and a button to download it. */
@Composable
private fun EffectDownload(entry: CatalogEntry?, config: AlertConfig, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    EffectPage(
        entry?.title.orEmpty(), entry?.id, onBack, choicesHeight = 16.dp,
        preview = {
            if (entry != null) {
                OnlinePicture(entry)
                Shade(entry.dimCenter)
                Column(
                    Modifier.fillMaxSize().padding(16.dp), Arrangement.Center, Alignment.CenterHorizontally,
                ) { AlarmWords(config, config.level, compact = true) }
            }
        },
    ) {
        if (entry == null) {
            Text("This effect is not available.")
            return@EffectPage
        }
        if (failed) Text("Could not download. Check your connection.", color = MaterialTheme.colorScheme.error)
        Button(
            onClick = {
                busy = true
                failed = false
                scope.launch {
                    failed = withContext(Dispatchers.IO) { Catalog.install(context, entry) } == null
                    busy = false
                }
            },
            enabled = !busy, modifier = Modifier.fillMaxWidth().height(48.dp),
        ) {
            if (busy) {
                CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                Text("Downloading", Modifier.padding(start = 12.dp))
            } else {
                Text(if (failed) "Retry" else "Download")
            }
        }
    }
}

/** A still, small copy of [AlarmFace]: what the screen looks like when this effect rings. */
@Composable
private fun MiniAlarm(config: AlertConfig, dimCenter: Boolean, picture: @Composable () -> Unit) {
    val shadow = TextStyle(shadow = Shadow(Color(0xB0000000), Offset(0f, 1f), 8f))
    // Only a picture of an alarm, so a screen reader gets the card's name and not these words.
    Box(Modifier.fillMaxWidth().aspectRatio(0.62f).clearAndSetSemantics {}) {
        picture()
        Box(Modifier.fillMaxSize().background(Color(0x30000000)))
        if (dimCenter) {
            Box(Modifier.fillMaxSize().background(Brush.radialGradient(listOf(Color(0x90000000), Color.Transparent))))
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

/** One effect: a large preview, [choices] below it, and [actions] that always stay in reach. */
@Composable
private fun EffectPage(
    title: String, id: String?, onBack: () -> Unit, choicesHeight: Dp, preview: @Composable () -> Unit,
    choices: @Composable ColumnScope.() -> Unit = {}, actions: @Composable ColumnScope.() -> Unit,
) {
    Column(topInsets.fillMaxSize()) {
        Row(Modifier.padding(horizontal = 4.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") }
            Text(title, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
            if (id != null && Likes.available) LikeButton(id)
        }
        BoxWithConstraints(Modifier.weight(1f)) {
            // The preview takes what the choices below it leave, so most phones need no scrolling here.
            val previewHeight = (maxHeight - choicesHeight).coerceAtLeast(300.dp)
            Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
                Box(Modifier.fillMaxWidth().height(previewHeight).clip(RoundedCornerShape(28.dp))) { preview() }
                choices()
            }
        }
        Surface(color = MaterialTheme.colorScheme.surfaceContainer, shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)) {
            Column(
                Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp), content = actions,
            )
        }
    }
}

@Composable
private fun EffectDetail(
    effect: ScreenEffect,
    settings: AppSettings,
    choosing: AlertKind?,
    onUse: (List<AlertKind>, Float, Float, Tuning) -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val shared = Section.LOOK !in settings.separate
    // Start on the alerts that already use this effect, so "Use" does not change another one by surprise.
    var picked by rememberSaveable(effect) {
        val using = choosing?.let(::listOf) ?: AlertKind.entries.filter { settings[it].playing == effect }
        mutableStateOf(Target.entries.firstOrNull { it.kinds == using } ?: Target.CHARGED)
    }
    val target = if (shared) Target.BOTH else picked
    val kind = if (target == Target.LOW) AlertKind.LOW else AlertKind.FULL

    // Until a slider is moved, it shows what the chosen alert already uses for this effect.
    var newSpeed by rememberSaveable(effect) { mutableStateOf<Float?>(null) }
    var newIntensity by rememberSaveable(effect) { mutableStateOf<Float?>(null) }
    var newTuning by rememberSaveable(effect, saver = TuningSaver) { mutableStateOf<Tuning?>(null) }
    val saved = settings[kind].takeIf { it.effect == effect }
    val speed = newSpeed ?: saved?.speed ?: 1f
    val intensity = newIntensity ?: saved?.intensity ?: 1f
    val tuning = newTuning ?: saved?.tuning ?: Tuning()
    val config = settings[kind].copy(effect = effect, effectOn = true, speed = speed, intensity = intensity, tuning = tuning)
    var failed by remember(effect.key, effect.version) { mutableStateOf(false) }

    EffectPage(
        effect.title, effect.shader, onBack, choicesHeight = 136.dp,
        // The same effect the alarm shows, so what you see here is what rings.
        preview = { AlarmFace(config, kind, settings[kind].level, compact = true, onEffectFailed = { failed = true }) },
        choices = {
            Spacer(Modifier.height(12.dp))
            if (failed) {
                Text("This effect does not run on this phone.", color = MaterialTheme.colorScheme.error)
                Spacer(Modifier.height(12.dp))
            }
            PresetRow("Speed", SPEEDS, speed) { newSpeed = it }
            PresetRow("Intensity", INTENSITIES, intensity) { newIntensity = it }
            EffectControls(effect, tuning) { newTuning = it }
        },
    ) {
        Catalog.updates.firstOrNull { it.id == effect.shader }?.let { UpdateBar(listOf(it), "New version available", "Update") }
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
                onClick = { MonitorService.test(context, kind, Trial(effect, speed, intensity, tuning)) },
                modifier = Modifier.height(48.dp),
            ) { Text("Test") }
            Button(
                onClick = { onUse(target.kinds, speed, intensity, tuning) },
                modifier = Modifier.weight(1f).height(48.dp),
            ) { Text("Use this effect") }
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
                            .background(androidx.compose.ui.graphics.Color(value[0], value[1], value[2])),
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
    if (tuning != Tuning()) {
        TextButton(onClick = { onChange(Tuning()) }) { Text("Back to the author's settings") }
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
