// Ohne Android-SDK (nur Protokoll, Ton-Zeitsteuerung und Analyse): gradle -PcoreOnly :core:test
val coreOnly = providers.gradleProperty("coreOnly").isPresent

pluginManagement {
    repositories {
        if (!providers.gradleProperty("coreOnly").isPresent) google()
        mavenCentral()
        gradlePluginPortal()
    }
    plugins {
        kotlin("jvm") version "2.0.21"
        kotlin("android") version "2.0.21"
        id("com.android.application") version "8.7.3"
    }
}
dependencyResolutionManagement {
    repositories {
        if (!coreOnly) google()
        mavenCentral()
    }
}
rootProject.name = "mace-tv"
include(":core")
if (!coreOnly) include(":app")
