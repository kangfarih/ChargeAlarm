package com.farih.chargealarm

import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

private enum class Tab(val label: String, val icon: LineIcon) {
    HOME("Home", LineIcon.Home), EFFECTS("Effects", LineIcon.Effects),
    ALERTS("Alerts", LineIcon.Alerts), SETTINGS("Settings", LineIcon.Settings)
}

/** The bottom bar and the tab it shows. Each tab reads the saved settings when it opens. */
@Composable
fun AppShell(store: Store, resumes: Int, updates: UpdateChecker, theme: ThemeMode, onTheme: (ThemeMode) -> Unit) {
    val pager = rememberPagerState { Tab.entries.size }
    // Follows a swipe as soon as it is past halfway, so the bottom bar keeps up with the finger.
    val tab = Tab.entries[pager.targetPage]
    val scope = rememberCoroutineScope()
    // Keeps each tab's scroll position and filter while another one is showing.
    val tabs = rememberSaveableStateHolder()
    // Set while the user picks an effect for one alert, with the tab to go back to in [returnTo].
    var choosing by rememberSaveable { mutableStateOf<AlertKind?>(null) }
    // Set while the user changes the effect one alert already has.
    var editing by rememberSaveable { mutableStateOf<AlertKind?>(null) }
    var returnTo by rememberSaveable { mutableStateOf(Tab.HOME) }
    // An open effect page has a preview to touch, so swiping is off there.
    var detailOpen by remember { mutableStateOf(false) }
    val inDetail = tab == Tab.EFFECTS && detailOpen

    fun go(next: Tab) {
        scope.launch { pager.animateScrollToPage(next.ordinal) }
    }

    /** Opens the effect this alert has, or the list when it has none. */
    fun effect(kind: AlertKind) {
        // Read from the pager: a screen may still hold this function from before the tab changed.
        returnTo = Tab.entries[pager.targetPage]
        val edit = store.settings[kind].playing != null
        editing = kind.takeIf { edit }
        choosing = kind.takeIf { !edit }
        tabs.removeState(Tab.EFFECTS.name)      // start here, not at an effect left open earlier
        detailOpen = edit
        go(Tab.EFFECTS)
    }

    // The page an alert's effect was changed on is not kept: the Effects tab starts at the list again.
    fun endEditing() {
        if (editing != null) tabs.removeState(Tab.EFFECTS.name)
        editing = null
    }

    fun leave(next: Tab) {
        choosing = null
        endEditing()
        go(next)
    }

    // Swiping away from the list gives up picking an effect for an alert.
    LaunchedEffect(pager.settledPage) {
        if (pager.settledPage != Tab.EFFECTS.ordinal) {
            choosing = null
            endEditing()
        }
    }

    // Waits while an effect page is open, so it does not come between the user and unsaved changes.
    if (!inDetail) UpdatePopup(store, updates)

    // Registered before the tab's own handler, so an open effect page closes first.
    BackHandler(tab != Tab.HOME) { leave(if (choosing != null) returnTo else Tab.HOME) }
    Scaffold(
        // Each screen pads itself for the status bar; the bar below handles the navigation bar.
        contentWindowInsets = WindowInsets(0),
        bottomBar = {
            // An open effect needs the room for its controls.
            if (!inDetail) BottomBar(tab) { if (it != tab) leave(it) }
        },
    ) { padding ->
        // imePadding keeps the text field being edited above the keyboard.
        HorizontalPager(
            pager, Modifier.padding(padding).consumeWindowInsets(padding).imePadding(),
            userScrollEnabled = !inDetail,
        ) { page ->
            val shown = Tab.entries[page]
            tabs.SaveableStateProvider(shown.name) {
                when (shown) {
                    Tab.HOME -> HomeScreen(store, resumes, updates, ::effect)
                    Tab.EFFECTS -> EffectsScreen(
                        store, choosing, editing, { detailOpen = it },
                        onChoose = {
                            editing = null
                            choosing = it
                        },
                        // While editing, the page stays as it is until it has slid away.
                        onDone = { if (editing != null) go(returnTo) else leave(returnTo) },
                    )
                    Tab.ALERTS -> AlertsScreen(store, resumes, ::effect)
                    Tab.SETTINGS -> SettingsScreen(store, resumes, updates, theme, onTheme)
                }
            }
        }
    }
}

/** Tells once about each new version. After "Later", Home and Settings still offer it. */
@Composable
private fun UpdatePopup(store: Store, updates: UpdateChecker) {
    var asked by remember { mutableIntStateOf(store.updateAsked) }
    if (updates.state != UpdateState.AVAILABLE || updates.version <= asked) return

    fun close() {
        asked = updates.version
        store.updateAsked = asked
    }

    AlertDialog(
        onDismissRequest = ::close,
        title = { Text("Update available") },
        text = { Text("A new version of Battery Alarm is on Google Play. You can keep using the app while it downloads.") },
        confirmButton = {
            Button(onClick = {
                close()
                updates.start()
            }) { Text("Update") }
        },
        dismissButton = { TextButton(onClick = ::close) { Text("Later") } },
    )
}

/** A slim bar: a thin line on top, and the selected tab shown by colour alone. */
@Composable
private fun BottomBar(selected: Tab, onSelect: (Tab) -> Unit) {
    val colors = MaterialTheme.colorScheme
    val updates = Catalog.updates.size
    Column(Modifier.background(colors.surface)) {
        HorizontalDivider(thickness = 1.dp, color = colors.outlineVariant)
        Row(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).selectableGroup()) {
            for (tab in Tab.entries) {
                val on = tab == selected
                val color by animateColorAsState(if (on) colors.primary else colors.onSurfaceVariant, label = "tab")
                Column(
                    Modifier.weight(1f).heightIn(min = 60.dp).selectable(on, role = Role.Tab) { onSelect(tab) }.padding(vertical = 8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
                ) {
                    BadgedBox(badge = {
                        if (tab == Tab.EFFECTS && updates > 0) {
                            Badge(
                                Modifier.semantics { contentDescription = if (updates == 1) "1 update" else "$updates updates" },
                                containerColor = colors.primary, contentColor = colors.onPrimary,
                            ) { Text("$updates") }
                        }
                    }) { Icon(if (on) tab.icon.selected else tab.icon.normal, contentDescription = null, tint = color) }
                    Text(tab.label, color = color, style = MaterialTheme.typography.labelMedium, maxLines = 1)
                }
            }
        }
    }
}
