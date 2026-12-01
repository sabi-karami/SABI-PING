package com.uacspoofer.mobile.simorgh

import com.uacspoofer.mobile.core.ConnectionState
import com.uacspoofer.mobile.engine.EngineMode
import org.junit.Assert.assertEquals
import org.junit.Test

class StickySelectionTest {
    private fun connected(selection: Selection, exit: String) = CurrentLocation(
        connection = ConnectionState.CONNECTED,
        selection = selection,
        runningEngine = selection.engine,
        exit = ExitCheck(viaTunnel = true, countryCode = exit, ip = "1.2.3.4", phase = ExitPhase.DONE),
        engineReportedCode = exit,
    )

    @Test fun pickedCountryStaysTheTitleAfterConnect() {
        val loc = connected(Selection(EngineMode.UAC_POW, "DE"), exit = "NO")
        assertEquals("DE", loc.stickyCode)
    }

    @Test fun differentExitIsShownBesideThePick() {
        val loc = connected(Selection(EngineMode.FOXY_FIREFOX, "DE"), exit = "NO")
        assertEquals("NO", loc.exitMismatchCode)
        val same = connected(Selection(EngineMode.FOXY_FIREFOX, "DE"), exit = "DE")
        assertEquals("", same.exitMismatchCode)
    }

    @Test fun automaticSelectionFollowsTheMeasuredExit() {
        val auto = connected(Selection(EngineMode.UAC_POW, "", autoEngine = false), exit = "NL")
        assertEquals(auto.displayCode, auto.stickyCode)
        val autoMode = connected(Selection(EngineMode.UAC_POW, "DE", autoEngine = true), exit = "NL")
        assertEquals(autoMode.displayCode, autoMode.stickyCode)
    }
}
