package com.farih.chargealarm

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private lateinit var updates: UpdateChecker
    private val resumes = mutableIntStateOf(0)    // makes the screen re-check permissions
    private val askNotifications =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { resumes.intValue++ }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        MonitorService.start(this)
        Likes.load(this)
        updates = UpdateChecker(this)
        updates.register()
        if (savedInstanceState == null && Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        val store = Store(this)
        setContent {
            var theme by remember { mutableStateOf(store.theme) }
            val dark = theme.isDark()
            // The clock and battery at the top must stay readable when the choice differs from the phone's.
            LaunchedEffect(dark) {
                val clear = android.graphics.Color.TRANSPARENT
                val bars = if (dark) SystemBarStyle.dark(clear) else SystemBarStyle.light(clear, 0x66000000)
                enableEdgeToEdge(bars, bars)
            }
            AppTheme(dark) {
                Surface(color = MaterialTheme.colorScheme.surface) {
                    AppShell(store, resumes.intValue, updates, theme) {
                        theme = it
                        store.theme = it
                    }
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        // Finds new and updated effects. The default ones come by themselves; the user decides about the others.
        lifecycleScope.launch(Dispatchers.IO) {
            Catalog.refresh(applicationContext)
            Catalog.fetchDefaults(applicationContext)
        }
        lifecycleScope.launch(Dispatchers.IO) { Likes.refresh(applicationContext) }
    }

    override fun onResume() {
        super.onResume()
        resumes.intValue++
        updates.check()
    }

    override fun onDestroy() {
        updates.unregister()
        super.onDestroy()
    }
}
