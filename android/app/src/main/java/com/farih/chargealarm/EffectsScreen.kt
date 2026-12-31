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
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Ways to sort all effects. The other chips are categories. */
private const val FOR_YOU = "For you"
private const val POPULAR = "Popular"
private const val RANDOM = "Random"
private const val ALL = "All"
private val SORTS = listOf(FOR_YOU, POPULAR, RANDOM, ALL)
private val PINK = Color(0xFFEC4899)

private val CATEGORY_ORDER = listOf("Magic", "Weather", "Alert", "Retro")

/**
 * Browse the effects, open one to try it, then use it for an alert.
 * With [choosing], another tab sent the user here to pick one for that alert. With [editing], to change the one it has.
 * [onChoose] goes from editing to picking another, and [onDone] back to where the user came from.
 */
@Composable
fun EffectsScreen(
    store: Store, choosing: AlertKind?, editing: AlertKind?, onDetail: (Boolean) -> Unit, onChoose: (AlertKind) -> Unit, onDone: () -> Unit,
) {
    val context = LocalContext.current
    val (settings, update) = rememberSettings(store)
    var open by rememberSaveable { mutableStateOf(editing?.let { settings[it].effect?.shader }) }
    var filter by rememberSaveable { mutableStateOf(FOR_YOU) }
    var shuffle by rememberSaveable { mutableStateOf(kotlin.random.Random.nextInt()) }
    val grid = rememberLazyGridState()      // kept here so closing an effect returns to the same place

    // Looked up when the app opens, and again each time this tab is shown.
    val published = Catalog.published
    LaunchedEffect(Unit) { withContext(Dispatchers.IO) { Catalog.refresh(context) } }
    LaunchedEffect(Unit) { withContext(Dispatchers.IO) { Likes.refresh(context) } }

    // One that is no longer a default or published goes from here, unless an alert uses it or someone downloaded it.
    val inUse = AlertKind.entries.map { settings[it].effect?.shader }
    val installed = Effects.all.filter { effect ->
        val defaults = Catalog.defaults ?: return@filter true
        effect.shader in defaults || effect.shader in Catalog.online || effect.shader in inUse ||
            (effect.source != null && !effect.auto && builtInEffects.none { it.shader == effect.shader })
    }
    val items = published.filter { entry -> installed.none { it.shader == entry.id } }.map { EffectItem(it.id, Catalog.categoriesFor(it.id, it.category), entry = it) } +
        installed.map { EffectItem(it.shader, Catalog.categoriesFor(it.shader, it.category), effect = it) }
    // The chips follow the admin's order; a category only this phone knows comes after.
    val present = items.flatMap { it.categories }.distinct()
    val chips = Catalog.categoryOrder.filter { it in present } + present.filter { it !in Catalog.categoryOrder }
    // Kept while this tab is open, so nothing moves away under the finger after a like or a download.
    val order = remember(filter, shuffle, items.map { it.id to it.categories }.toSet(), Likes.counts.isEmpty(), Catalog.defaults) {
        when (filter) {
            FOR_YOU -> recommended(items, settings, Likes.mine, Likes.counts)
            POPULAR -> items.sortedByDescending { Likes.counts[it.id] ?: 0 }
            RANDOM -> items.sortedBy { it.id }.shuffled(kotlin.random.Random(shuffle))
            // The defaults first, in the Studio's order.
            ALL -> Catalog.defaults.orEmpty().let { first -> items.sortedBy { item -> first.indexOf(item.id).let { if (it < 0) first.size else it } } }
            else -> items.filter { filter in it.categories }
        }.map { it.id }
    }
    val shownItems = order.mapNotNull { id -> items.firstOrNull { it.id == id } }

    fun use(kinds: List<AlertKind>, effect: ScreenEffect, speed: Float, intensity: Float, tuning: Tuning) {
        var next = settings
        for (kind in kinds) next = next.withEffect(kind, effect, speed, intensity, tuning)
        update(next)
        val where = if (kinds.size == 2 || Section.LOOK !in next.separate) "both alerts" else kinds.first().label
        val done = if (editing != null) "Saved for $where" else "${effect.title} is set for $where"
        Toast.makeText(context, done, Toast.LENGTH_SHORT).show()
    }

    fun close() = if (editing != null) onDone() else open = null
    BackHandler(open != null) { close() }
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
            EffectDownload(published.firstOrNull { it.id == shown }, onBack = ::close)
        } else if (effect != null) {
            EffectDetail(
                effect, settings, choosing, editing,
                onSave = { kinds, speed, intensity, tuning ->
                    use(kinds, effect, speed, intensity, tuning)
                    if (editing == null) {
                        open = null
                        if (choosing != null) onDone()
                    }
                },
                onChange = {
                    open = null
                    onChoose(it)
                },
                onBack = ::close,
            )
        } else {
            EffectGrid(
                grid, settings, choosing, onDone, chips, shownItems, filter,
                onFilter = {
                    if (it == RANDOM) shuffle++      // a new order each time
                    filter = it
                },
                onOpen = { open = it },
            )
        }
    }
}

val topInsets @Composable get() =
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
        items(items, key = { it.id }) { item ->
            if (item.effect != null) {
                EffectCard(item.effect, settings, updates.any { it.id == item.id }) { onOpen(item.effect.key) }
            } else if (item.entry != null) {
                NewCard(item.entry) { onOpen(item.id) }
            }
        }
    }
}

@Composable
private fun EffectCard(effect: ScreenEffect, settings: AppSettings, update: Boolean, onClick: () -> Unit) {
    // The alerts that use this effect right now.
    val using = AlertKind.entries.filter { settings[it].playing == effect }
    // The picture is the card: nothing around it competes with the effect.
    Column(Modifier.clip(RoundedCornerShape(24.dp)).clickable(onClick = onClick)) {
        Box(Modifier.clip(RoundedCornerShape(24.dp))) {
            MiniAlarm { EffectPicture(effect, Modifier.fillMaxSize()) }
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
fun LikeButton(id: String) {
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
private fun NewCard(entry: CatalogEntry, onClick: () -> Unit) {
    Column(Modifier.clip(RoundedCornerShape(24.dp)).clickable(onClick = onClick)) {
        Box(Modifier.clip(RoundedCornerShape(24.dp))) {
            MiniAlarm { OnlinePicture(entry) }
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
fun UpdateBar(entries: List<CatalogEntry>, text: String, button: String) {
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
private fun EffectDownload(entry: CatalogEntry?, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    EffectPage(
        entry?.title.orEmpty(), subtitle = null, onBack,
        end = { if (entry != null && Likes.available) LikeButton(entry.id) },
        preview = {
            // Only the effect, like its page once it is on the phone. The words and buttons are on the real alarm.
            if (entry != null) OnlinePicture(entry)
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

/** The effect's picture at the size of a phone screen, for the cards in the list. */
@Composable
private fun MiniAlarm(picture: @Composable () -> Unit) {
    // Only the effect, as on the effect's own page: the alert's words and the darkening belong to the full-screen alarm.
    // No semantics, so a screen reader gets the card's name.
    Box(Modifier.fillMaxWidth().aspectRatio(0.62f).clearAndSetSemantics {}) { picture() }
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
