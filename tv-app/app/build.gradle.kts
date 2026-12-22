plugins {
    id("com.android.application")
    kotlin("android")
}

// Version der App: hier und im Verlauf in tv-app/CLAUDE.md. versionCode zählt mit jeder Ausgabe hoch.
android {
    namespace = "tv.mace.app"
    compileSdk = 35
    defaultConfig {
        applicationId = "tv.mace.app"
        minSdk = 26
        // 34 ignoriert den Weckruf an den Bildschirm ohne Sonderrecht TURN_SCREEN_ON,
        // 35 verbietet zusätzlich den Start des Wiedergabe-Dienstes beim Einschalten
        targetSdk = 33
        versionCode = 3
        versionName = "0.3.0"
    }
    signingConfigs {
        // Offener Testschlüssel: nur dafür da, dass eine neue Testversion über die alte installiert werden kann.
        create("test") {
            storeFile = file("test.keystore")
            storePassword = "mace-test"
            keyAlias = "test"
            keyPassword = "mace-test"
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("test")
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    packaging { resources.excludes += setOf("META-INF/**", "org/bouncycastle/**", "DebugProbesKt.bin") }
    lint { abortOnError = true; checkReleaseBuilds = false; disable += "ExpiredTargetSdkVersion" }   // die Regel gilt nur für den Play Store
}

dependencies { implementation(project(":core")) }
