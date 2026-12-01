package com.uacspoofer.mobile.ui

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FoxySignInHelpersTest {
    @Test fun recognisesFastlyChallengePage() {
        assertTrue(isFastlyChallengeTitle("Client Challenge"))
        assertTrue(isFastlyChallengeTitle(" client challenge "))
        assertFalse(isFastlyChallengeTitle("Mozilla accounts"))
        assertFalse(isFastlyChallengeTitle(null))
    }

    @Test fun forceLightScriptSetsTheLightTheme() {
        assertTrue("data-theme','light'" in FORCE_LIGHT_JS)
        assertTrue("colorScheme='light'" in FORCE_LIGHT_JS)
    }
}
