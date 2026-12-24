plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// A release build sets the version from its tag and signs with the upload key.
// Without these variables (a normal local build) the defaults below are used.
val releaseVersion = providers.environmentVariable("VERSION_NAME").getOrElse("0.1.0")
val keystore = providers.environmentVariable("KEYSTORE_FILE").orNull

android {
    namespace = "com.farih.chargealarm"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.farih.chargealarm"
        minSdk = 26
        targetSdk = 36
        // Play needs a higher number for every upload: 1.2.3 becomes 10203.
        val (major, minor, patch) = releaseVersion.split(".").map { it.toInt() }
        versionCode = major * 10000 + minor * 100 + patch
        versionName = releaseVersion
        // Where published effects are listed. Debug builds can point elsewhere: -PcatalogUrl=http://10.0.2.2:8000
        buildConfigField("String", "CATALOG_URL", "\"https://battery-alarm-effects-studio.vercel.app\"")
    }
    // The number of the Google Cloud project linked in Play Console, not a secret. Likes stay off while it is 0: docs/likes.md
    defaultConfig.buildConfigField("long", "PLAY_PROJECT", "20774394022L")
    if (keystore != null) {
        signingConfigs.create("release") {
            storeFile = file(keystore)
            storePassword = providers.environmentVariable("KEYSTORE_PASSWORD").get()
            keyAlias = providers.environmentVariable("KEY_ALIAS").get()
            keyPassword = providers.environmentVariable("KEY_PASSWORD").get()
        }
        buildTypes.getByName("release").signingConfig = signingConfigs.getByName("release")
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    providers.gradleProperty("catalogUrl").orNull?.let {
        buildTypes.getByName("debug").buildConfigField("String", "CATALOG_URL", "\"$it\"")
    }
    // R8 drops unused code and resources. It also gives Play a mapping file for crash reports.
    buildTypes.getByName("release") {
        isMinifyEnabled = true
        isShrinkResources = true
        proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
    }
    // The effect textures are shared with the Mac app.
    sourceSets.getByName("main").assets.directories.add("../../shared/textures")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    val compose = platform("androidx.compose:compose-bom:2025.12.00")
    implementation(compose)
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.core:core-ktx:1.18.0")
    implementation("com.google.android.play:app-update:2.1.0")
    implementation("com.google.android.play:integrity:1.7.0")     // proves that a like comes from this app
    // The Play library brings an old Fragment that breaks registerForActivityResult.
    implementation("androidx.fragment:fragment:1.8.9")
}
