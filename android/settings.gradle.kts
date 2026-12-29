// Mirror Maven Central milik Google dipakai lebih dulu: identik isinya, tetapi tidak membatasi
// sebanyak repo.maven.apache.org saat unduhan pertama. mavenCentral tetap dicoba sebagai cadangan.
pluginManagement {
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}
rootProject.name = "PixelWarna"
include(":app")
