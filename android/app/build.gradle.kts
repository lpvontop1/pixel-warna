import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

/** Sinkronkan www/ (satu web root untuk Android, Windows, web) ke assets/www sebelum build. */
val syncWww by tasks.registering(Sync::class) {
    from("../../www")
    into("src/main/assets/www")
    exclude("**/.DS_Store")
}
tasks.named("preBuild") { dependsOn("syncWww") }

android {
    namespace = "gg.zdn.pixelwarna"
    compileSdk = 35

    defaultConfig {
        applicationId = "gg.zdn.pixelwarna"
        minSdk = 26            // Android 8.0
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        setProperty("archivesBaseName", "PixelWarna")
    }

    // Penandatanganan: baca keystore.properties bila ada (rilis), jika tidak pakai debug (untuk pengembangan).
    val ksProps = Properties().apply {
        val f = rootProject.file("keystore.properties")
        if (f.exists()) f.inputStream().use { load(it) }
    }
    signingConfigs {
        if (ksProps.getProperty("storeFile") != null) {
            create("release") {
                storeFile = rootProject.file(ksProps.getProperty("storeFile"))
                storePassword = ksProps.getProperty("storePassword")
                keyAlias = ksProps.getProperty("keyAlias")
                keyPassword = ksProps.getProperty("keyPassword")
            }
        }
    }
    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = if (ksProps.getProperty("storeFile") != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    androidResources { noCompress += listOf("woff2", "pxw") }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}

// Penulis: zdn_gg · PixelWarna
