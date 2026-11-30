plugins {
    id("com.android.application")
}

android {
    namespace = "com.escudolimpo.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.escudolimpo.tv"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // assinado com a chave de depuração: suficiente para instalar na própria TV
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
