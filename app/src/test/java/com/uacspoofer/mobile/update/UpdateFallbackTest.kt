package com.uacspoofer.mobile.update

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateFallbackTest {
    private fun json(tag: String, draft: Boolean = false, pre: Boolean = false, name: String = "") = """
        {"tag_name":"$tag","name":"$name","draft":$draft,"prerelease":$pre,"body":"notes",
         "html_url":"https://github.com/sabi-karami/SABI-PING/releases/tag/$tag",
         "assets":[
           {"name":"uac-1.3.0-arm64-v8a.apk","browser_download_url":"https://x/uac.apk"},
           {"name":"SABI-PING-1.3.0-arm64-v8a.apk","browser_download_url":"https://x/sabi-ping.apk"},
           {"name":"SABI-PING-1.3.0-universal.apk","browser_download_url":"https://x/u.apk"}]}
    """.trimIndent()

    @Test fun prefersSabiPingAssetAndTitleFallback() {
        val r = parseReleaseJson(json("v1.3.0"), APK_VARIANT_ARM64)!!
        assertEquals("SABI-PING-1.3.0-arm64-v8a.apk", r.apkName)
        assertEquals("SABI PING 1.3.0", r.title)
        assertEquals("1.3.0", r.version)
    }

    @Test fun draftsAndPrereleasesAreNeverOffered() {
        assertNull(parseReleaseJson(json("v9.0.0", draft = true), APK_VARIANT_ARM64))
        assertNull(parseReleaseJson(json("v9.0.0", pre = true), APK_VARIANT_ARM64))
        assertEquals(UpdateCheckResult.Current, decideUpdate(null, "1.0.0"))
    }

    @Test fun onlyNewerVersionsAreOffered() {
        val r = parseReleaseJson(json("v1.3.0"), APK_VARIANT_ARM64)!!
        assertTrue(decideUpdate(r, "1.2.9") is UpdateCheckResult.Available)
        assertEquals(UpdateCheckResult.Current, decideUpdate(r, "1.3.0"))
        assertEquals(UpdateCheckResult.Current, decideUpdate(r, "1.4.0"))
    }

    @Test fun redirectGivesTagAndAssetUrl() {
        assertEquals("v1.4.2", tagFromLatestRedirect("https://github.com/sabi-karami/SABI-PING/releases/tag/v1.4.2"))
        assertEquals("v1.4.2", tagFromLatestRedirect("https://github.com/sabi-karami/SABI-PING/releases/tag/v1.4.2/"))
        assertNull(tagFromLatestRedirect("https://github.com/sabi-karami/SABI-PING/releases"))
        assertNull(tagFromLatestRedirect(null))
        val r = releaseFromTag("v1.4.2", APK_VARIANT_ARM64)!!
        assertEquals("SABI-PING-1.4.2-arm64-v8a.apk", r.apkName)
        assertEquals("https://github.com/sabi-karami/SABI-PING/releases/download/v1.4.2/SABI-PING-1.4.2-arm64-v8a.apk", r.apkUrl)
        assertNull(releaseFromTag("latest", APK_VARIANT_ARM64))
        assertEquals(UpdateCheckResult.Current, decideUpdate(r, "1.4.2"))
    }

    @Test fun scoringNoLongerPrefersUacNames() {
        assertEquals(120, scoreReleaseApk("SABI-PING-1.3.0-arm64-v8a.apk", APK_VARIANT_ARM64))
        assertEquals(100, scoreReleaseApk("uac-1.3.0-arm64-v8a.apk", APK_VARIANT_ARM64))
    }
}
