package com.farih.chargealarm

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.mutableIntStateOf

class MainActivity : ComponentActivity() {
    private lateinit var updates: UpdateChecker
    private val resumes = mutableIntStateOf(0)    // makes the screen re-check permissions
    private val askNotifications =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { resumes.intValue++ }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        MonitorService.start(this)
        updates = UpdateChecker(this)
        updates.register()
        if (savedInstanceState == null && Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        val store = Store(this)
        setContent {
            val dark = isSystemInDarkTheme()
            // Android 12+ takes the colours from the wallpaper.
            val colors = when {
                Build.VERSION.SDK_INT >= 31 -> if (dark) dynamicDarkColorScheme(this) else dynamicLightColorScheme(this)
                dark -> darkColorScheme()
                else -> lightColorScheme()
            }
            MaterialTheme(colors) {
                Surface(color = MaterialTheme.colorScheme.surface) { SettingsScreen(store, resumes.intValue, updates) }
            }
        }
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
