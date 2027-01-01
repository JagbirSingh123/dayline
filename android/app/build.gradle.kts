plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

// Raise SHELL when anything under android/ changes. Changes under web/ reach the phone without a new APK.
val shell = 2
val web = (System.getenv("WEB_VERSION") ?: "1").toInt()

android {
    namespace = "app.dayline"
    compileSdk = 35
    defaultConfig {
        applicationId = "app.dayline"; minSdk = 33; targetSdk = 34
        versionCode = shell; versionName = "$shell.$web"
        buildConfigField("int", "SHELL", "$shell"); buildConfigField("int", "WEB", "$web")
        buildConfigField("String", "REPO", "\"JagbirSingh123/dayline\"")
    }
    buildFeatures { buildConfig = true }
    signingConfigs { System.getenv("KEYSTORE")?.let { k -> create("release") { storeFile = file(k); storePassword = System.getenv("KEYSTORE_PASS"); keyAlias = "dayline"; keyPassword = System.getenv("KEYSTORE_PASS"); storeType = "pkcs12"; enableV1Signing = false; enableV2Signing = true; enableV3Signing = true } } }
    buildTypes { debug { buildConfigField("String", "CHAT_APPS", "\"com.whatsapp,com.whatsapp.w4b,com.android.shell\"") }; release { buildConfigField("String", "CHAT_APPS", "\"com.whatsapp,com.whatsapp.w4b\"");  isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "rules.pro"); signingConfig = signingConfigs.findByName("release") } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("www"))
    lint { abortOnError = true; checkReleaseBuilds = true; disable += setOf("OldTargetApi", "GradleDependency", "AndroidGradlePluginVersion", "ExactAlarm", "BatteryLife", "SetJavaScriptEnabled", "UnusedResources", "ProtectedPermissions", "RequestInstallPackagesPolicy", "HardcodedText", "SetTextI18n", "IconLauncherShape", "MonochromeLauncherIcon", "DataExtractionRules", "Overdraw", "DiscouragedApi") }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

val www = tasks.register<Sync>("copyWeb") { from("../../web"); into(layout.buildDirectory.dir("www/www")) }
tasks.named("preBuild") { dependsOn(www) }
