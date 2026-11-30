plugins {
    id("com.android.application")
}

// O número da versão vem do GitHub (cada envio = versão nova). Localmente fica 1.
val buildNumber = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1

android {
    namespace = "com.escudolimpo.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.escudolimpo.tv"
        minSdk = 26
        targetSdk = 35
        versionCode = buildNumber
        versionName = "1.$buildNumber"
    }

    buildFeatures {
        buildConfig = true
    }

    // Assinatura fixa: o GitHub cria o arquivo a partir do segredo KEYSTORE_BASE64.
    // Assim as atualizações instalam por cima, e a chave nunca fica no código público.
    signingConfigs {
        getByName("debug") {
            val ks = file("escudo.keystore")
            if (ks.exists()) {
                storeFile = ks
                storePassword = "escudotv"
                keyAlias = "escudo"
                keyPassword = "escudotv"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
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
    implementation("androidx.core:core:1.13.1")
}
