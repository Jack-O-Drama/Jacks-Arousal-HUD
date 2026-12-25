Scriptname JAH_Controller extends Quest

String widget = "JacksArousalHUD/Widget.swf"
String settings = "JacksArousalHUD"
HUDFramework hud
GlobalVariable arousal
GlobalVariable willpower
GlobalVariable selfEsteem
GlobalVariable spirit
GlobalVariable trauma
GlobalVariable intox
GlobalVariable sceneRunning
Bool showEsteem = False
Bool showSpirit = False
Bool showTrauma = False
Bool showIntox = False
String[] lastStatText
Int[] lastStatRow
Float lastWill = -2.0
Float lastValue = -1.0
Int peakTicks = 0
Int loadedCheck = 0
Bool direct = False
Bool ready = False
Bool enabled = True
Bool showWill = True
Int barNames = 0
Bool paused = False
Bool simulated = False
Float demoValue
Int timerId = 71
Int settingsTimerId = 72
Int pendingSync = 0
Int orientation = 0
Int style = 0
Float positionX = 48.0
Float positionY = 540.0
Int color = 0xEE7799
Float opacity = 1.0
Float scaleFactor = 1.0
Bool percentage = True
Bool labelVisible = True
Bool heart = True
Bool divisions = True
Bool smooth = True
Bool pulse = True
Bool particles = True
Bool liquid = True
Float threshold = 20.0
Bool autoHide = False
Float hideDelay = 5.0

Event OnQuestInit()
    Initialize()
EndEvent

Event Actor.OnPlayerLoadGame(Actor sender)
    simulated = False
    Initialize()
EndEvent

Function Initialize()
    CancelTimer(timerId)
    UnregisterForRemoteEvent(Game.GetPlayer(), "OnPlayerLoadGame")
    RegisterForRemoteEvent(Game.GetPlayer(), "OnPlayerLoadGame")
    UnregisterForExternalEvent("OnMCMSettingChange|JacksArousalHUD")
    RegisterForExternalEvent("OnMCMSettingChange|JacksArousalHUD", "OnSettingChanged")
    ReadSettings()
    arousal = Game.GetFormFromFile(0x1E80D, "FPAttributes.esp") as GlobalVariable
    willpower = Game.GetFormFromFile(0xFAB, "FPAttributes.esp") as GlobalVariable
    selfEsteem = Game.GetFormFromFile(0xFAC, "FPAttributes.esp") as GlobalVariable
    spirit = Game.GetFormFromFile(0x7A67, "FPAttributes.esp") as GlobalVariable
    trauma = Game.GetFormFromFile(0x1E80B, "FPAttributes.esp") as GlobalVariable
    intox = Game.GetFormFromFile(0x1E80C, "FPAttributes.esp") as GlobalVariable
    sceneRunning = Game.GetFormFromFile(0x3A19C, "FPAttributes.esp") as GlobalVariable
    lastStatText = new String[4]
    lastStatRow = new Int[4]
    hud = HUDFramework.GetInstance()
    WarnMissing()
    ready = False
    lastValue = -1.0
    If hud && hud.IsWidgetRegistered(widget)
        hud.SetWidgetAutoload(widget, False)
    EndIf
    RefreshWidget()
EndFunction

; Tell the player once per load why the bars are not on screen.
Function WarnMissing()
    If !hud
        Debug.Notification("Jack's Arousal HUD: HUDFramework is missing.")
    ElseIf !arousal
        Debug.Notification("Jack's Arousal HUD: Sex Attributes (FPAttributes.esp) is missing.")
    EndIf
EndFunction

Function OnSettingChanged(String modName, String settingId)
    CancelTimer(settingsTimerId)
    StartTimer(0.25, settingsTimerId)
EndFunction

Function ReadSettings()
    If !MCM.IsInstalled()
        Return
    EndIf
    enabled = MCM.GetModSettingBool(settings, "bEnable:Main")
    showWill = MCM.GetModSettingBool(settings, "bWill:Main")
    barNames = MCM.GetModSettingInt(settings, "iNames:Main")
    showEsteem = MCM.GetModSettingBool(settings, "bEsteem:Main")
    showSpirit = MCM.GetModSettingBool(settings, "bSpirit:Main")
    showTrauma = MCM.GetModSettingBool(settings, "bTrauma:Main")
    showIntox = MCM.GetModSettingBool(settings, "bIntox:Main")
    percentage = MCM.GetModSettingBool(settings, "bPercentage:Main")
    labelVisible = MCM.GetModSettingBool(settings, "bLabel:Main")
    heart = MCM.GetModSettingBool(settings, "bHeart:Main")
    divisions = MCM.GetModSettingBool(settings, "bDivisions:Main")
    orientation = MCM.GetModSettingInt(settings, "iOrientation:Main")
    style = MCM.GetModSettingInt(settings, "iStyle:Main")
    If orientation == 1
        positionX = MCM.GetModSettingInt(settings, "iVerticalX:Main")
        positionY = MCM.GetModSettingInt(settings, "iVerticalY:Main")
    Else
        positionX = MCM.GetModSettingInt(settings, "iX:Main")
        positionY = MCM.GetModSettingInt(settings, "iY:Main")
    EndIf
    opacity = MCM.GetModSettingInt(settings, "iOpacity:Main") / 100.0
    scaleFactor = MCM.GetModSettingInt(settings, "iScale:Main") / 100.0
    smooth = MCM.GetModSettingBool(settings, "bSmooth:Main")
    pulse = MCM.GetModSettingBool(settings, "bPulse:Main")
    particles = MCM.GetModSettingBool(settings, "bParticles:Main")
    liquid = MCM.GetModSettingBool(settings, "bLiquid:Main")
    threshold = MCM.GetModSettingInt(settings, "iThreshold:Main")
    autoHide = MCM.GetModSettingBool(settings, "bAutoHide:Main")
    hideDelay = MCM.GetModSettingInt(settings, "iHideDelay:Main")
    Int preset = MCM.GetModSettingInt(settings, "iColor:Main")
    If preset == 1
        color = 0x83F271
    ElseIf preset == 2
        color = 0xFFC45E
    ElseIf preset == 3
        ; Match Game HUD: the game tints white with its own HUD color.
        color = 0xFFFFFF
    ElseIf preset == 4
        color = 65536 * MCM.GetModSettingInt(settings, "iRed:Main") + 256 * MCM.GetModSettingInt(settings, "iGreen:Main") + MCM.GetModSettingInt(settings, "iBlue:Main")
    Else
        color = 0xEE7799
    EndIf
EndFunction

Function RefreshWidget()
    CancelTimer(timerId)
    If !hud
        Return
    EndIf
    If !enabled || (!arousal && !simulated)
        If ready && hud.IsWidgetLoaded(widget)
            hud.SendMessageString(widget, "jahmenu", "0")
        EndIf
        Return
    EndIf
    If !hud.IsWidgetRegistered(widget)
        hud.RegisterWidget(Self, widget, positionX, positionY, True, False)
    ElseIf hud.IsWidgetLoaded(widget)
        HUD_WidgetLoaded(widget)
    Else
        hud.LoadWidget(widget)
    EndIf
    StartTimer(0.5, timerId)
EndFunction

Function ReloadWidget()
    RefreshWidget()
EndFunction

Function HUD_WidgetLoaded(String widgetId)
    If widgetId != widget || !enabled || (!arousal && !simulated)
        Return
    EndIf
    ready = True
    direct = False
    loadedCheck = 0
    pendingSync = 2
    Debug.Trace("[JAH] HUDFramework callback received for " + widgetId)
EndFunction

Function SyncWidget()
    hud.SetWidgetPosition(widget, positionX, positionY, True)
    hud.SetWidgetOpacity(widget, opacity, True)
    ; The vanilla style has no heart, so it also drops the heartbeat, particles and liquid.
    Bool fancy = style != 1
    String appearance = (color as String) + " | " + scaleFactor + " | " + (percentage as Int) + " | " + (labelVisible as Int) + " | " + ((heart && fancy) as Int) + " | " + (divisions as Int) + " | " + orientation + " | " + style
    hud.SendMessageString(widget, "jahappearance", appearance)
    String animation = (smooth as Int) + " | " + ((pulse && fancy) as Int) + " | " + threshold + " | " + (autoHide as Int) + " | " + hideDelay + " | " + ((particles && fancy) as Int) + " | " + ((liquid && fancy) as Int)
    hud.SendMessageString(widget, "jahanimation", animation)
    hud.SendMessageString(widget, "jahnames", barNames as String)
    lastValue = -1.0
    peakTicks = 0
    lastWill = -2.0
    SendValue()
    SendWill()
    SendStats(True)
    paused = Utility.IsInMenuMode()
    hud.SendMessageString(widget, "jahmenu", ((!paused) as Int) as String)
EndFunction

Event OnTimer(Int id)
    If id == settingsTimerId
        ReadSettings()
        RefreshWidget()
        Return
    EndIf
    If id != timerId
        Return
    EndIf
    If enabled && hud && (arousal || simulated)
        ; Ask HUDFramework only every few reads, or while waiting for the widget.
        Bool loaded = ready && loadedCheck > 0
        If loaded
            loadedCheck -= 1
        Else
            loaded = hud.IsWidgetLoaded(widget)
            loadedCheck = 3
            ; True when F4SE can reach the widget without the HUDFramework queue.
            direct = loaded && (UI.Get("HUDMenu", "root1.SafeRect_mc.JAH.directReady") as Bool)
        EndIf
        If loaded
            If !ready
                HUD_WidgetLoaded(widget)
            Else
                Bool inMenu = Utility.IsInMenuMode()
                If inMenu != paused
                    paused = inMenu
                    hud.SendMessageString(widget, "jahmenu", ((!paused) as Int) as String)
                EndIf
                If !paused
                    If pendingSync > 0
                        SyncWidget()
                        pendingSync -= 1
                    Else
                        SendValue()
                        SendWill()
                        SendStats(False)
                    EndIf
                EndIf
            EndIf
        Else
            ready = False
            ; HUDFramework restores registered autoload widgets after a reload.
            ; Re-register only when the registration itself was lost.
            If !hud.IsWidgetRegistered(widget)
                RefreshWidget()
                Return
            EndIf
        EndIf
        StartTimer(ReadInterval(), timerId)
    EndIf
EndEvent

; Arousal only moves quickly during a scene, so read once per second outside of one,
; twice in a scene, and four times near the top or while the bar holds at 100%.
Float Function ReadInterval()
    Bool inScene = sceneRunning && sceneRunning.GetValue() == 1.0
    If !inScene && peakTicks == 0
        Return 1.0
    ElseIf direct && (lastValue >= 85.0 || peakTicks > 0)
        Return 0.25
    EndIf
    Return 0.5
EndFunction

; Sends a single value: straight to the widget through F4SE when possible, else through
; HUDFramework, which delivers at most once per second.
Function SendNow(String command, String body)
    If direct
        Var[] args = new Var[2]
        args[0] = command
        args[1] = body
        UI.Invoke("HUDMenu", "root1.SafeRect_mc.JAH.receive", args)
    Else
        hud.SendMessageString(widget, command, body)
    EndIf
EndFunction

Int Function LustBand(Float value)
    If value >= 100.0
        Return 4
    ElseIf value >= 90.0
        Return 3
    ElseIf value >= 70.0
        Return 2
    ElseIf value >= 40.0
        Return 1
    EndIf
    Return 0
EndFunction

Function SendWill()
    Float value = -1.0
    If willpower && showWill
        value = willpower.GetValue()
    EndIf
    If (value < 0.0) != (lastWill < 0.0) || lastWill < -1.0 || value - lastWill >= 0.5 || lastWill - value >= 0.5 || (value != lastWill && (value == 0.0 || value == 100.0))
        SendNow("jahwill",value as String)
        lastWill = value
    EndIf
EndFunction

; Esteem and Spirit go from 0 to 100. TRAUMA and INTOX are levels from 0 to 5.
Float Function StatValue(Int index)
    GlobalVariable source
    Bool shown
    If index == 0
        source = selfEsteem
        shown = showEsteem
    ElseIf index == 1
        source = spirit
        shown = showSpirit
    ElseIf index == 2
        source = trauma
        shown = showTrauma
    Else
        source = intox
        shown = showIntox
    EndIf
    If !shown || !source
        Return -1.0
    EndIf
    Float value = source.GetValue()
    Float cap = 100.0
    If index >= 2
        cap = 5.0
    EndIf
    If value < 0.0
        value = 0.0
    ElseIf value > cap
        value = cap
    EndIf
    Return value
EndFunction

; Sends only the stats whose text or place changed, unless forced.
; Esteem and Spirit are bars stacked in order. Trauma and Intox are badges
; placed after the bars, side by side, only while their level is above 0.
Function SendStats(Bool force)
    If lastStatText == None || lastStatRow == None
        lastStatText = new String[4]
        lastStatRow = new Int[4]
    EndIf
    Int row = 0
    Int column = 0
    Int index = 0
    While index < 4
        Float value = StatValue(index)
        Float fill = -1.0
        String text = "-"
        Int position = -1
        Int slot = 0
        If value >= 0.0
            If index >= 2
                fill = value * 20.0
                text = ((value as Int) as String) + "/5"
                position = row
                If value >= 1.0
                    slot = column
                    column += 1
                EndIf
            Else
                fill = value
                text = (((value + 0.5) as Int) as String) + "%"
                position = row
                row += 1
            EndIf
        EndIf
        Int place = position * 10 + slot
        If force || text != lastStatText[index] || place != lastStatRow[index]
            ; HUDFramework splits on "|" only, so the text goes without spaces around it.
            ; Each stat is its own message, so queued ones must not replace each other.
            hud.SendMessageString(widget, "jahstat", (index as String) + " | " + fill + " |" + text + "| " + position + " | " + slot, False)
            lastStatText[index] = text
            lastStatRow[index] = place
        EndIf
        index += 1
    EndWhile
EndFunction

Function SendValue()
    Float value
    If simulated
        value = demoValue
    ElseIf arousal
        value = arousal.GetValue()
    Else
        Return
    EndIf
    If value < 0.0
        value = 0.0
    ElseIf value > 100.0
        value = 100.0
    EndIf
    ; Sex Attributes sets Arousal to 0 right after it reaches 100, faster than this
    ; script can read it. A drop from nearly full to empty is that moment, so the
    ; bar fills up and holds before it empties: 1 second when sent directly, 2 through
    ; HUDFramework, which keeps only the newest value and could lose the 100.
    If peakTicks > 0
        peakTicks -= 1
        If peakTicks > 0 && value < 80.0
            Return
        EndIf
        peakTicks = 0
    ElseIf !simulated && lastValue >= 80.0 && lastValue < 100.0 && value <= 5.0
        SendNow("jahvalue", "100.0")
        lastValue = 100.0
        peakTicks = 4
        Return
    EndIf
    ; HUDFramework uses the game's own HUD queue, so send whole points only.
    ; The widget glides between them.
    If lastValue < 0.0 || (value as Int) != (lastValue as Int) || (value != lastValue && (value == 0.0 || value == 100.0 || LustBand(value) != LustBand(lastValue)))
        SendNow("jahvalue", value as String)
        lastValue = value
    EndIf
EndFunction

Function Simulate(Float value)
    demoValue = value
    simulated = True
    If ready && hud && hud.IsWidgetLoaded(widget)
        SendValue()
    Else
        RefreshWidget()
    EndIf
EndFunction

; MCM button. Shows the full-arousal effects without touching Sex Attributes.
Function PreviewFull()
    Simulate(100.0)
EndFunction

Function StopSimulation()
    simulated = False
    RefreshWidget()
EndFunction

Function ShowDebug()
    String info = "HUDFramework: " + ((hud != None) as String) + " | Sex Attributes global: " + ((arousal != None) as String)
    If arousal
        info += " | Real: " + arousal.GetValue()
    EndIf
    If willpower
        info += " | Will: " + willpower.GetValue()
    EndIf
    If selfEsteem && spirit && trauma && intox
        info += " | Esteem: " + selfEsteem.GetValue() + " | Spirit: " + spirit.GetValue() + " | Trauma: " + trauma.GetValue() + " | Intox: " + intox.GetValue()
    EndIf
    If hud
        info += " | Registered: " + (hud.IsWidgetRegistered(widget) as String) + " | Load requested: " + (hud.IsWidgetLoaded(widget) as String)
    EndIf
    info += " | Callback: " + (ready as String) + " | Direct: " + (direct as String) + " | Reads every: " + ReadInterval() + "s" + " | Last value queued: " + lastValue
    If simulated
        info += " | Widget test: " + demoValue
    EndIf
    Debug.MessageBox(info)
EndFunction

Function ResetSettings()
    MCM.SetModSettingBool(settings, "bEnable:Main", True)
    MCM.SetModSettingBool(settings, "bWill:Main", True)
    MCM.SetModSettingInt(settings, "iNames:Main", 0)
    MCM.SetModSettingBool(settings, "bEsteem:Main", False)
    MCM.SetModSettingBool(settings, "bSpirit:Main", False)
    MCM.SetModSettingBool(settings, "bTrauma:Main", False)
    MCM.SetModSettingBool(settings, "bIntox:Main", False)
    MCM.SetModSettingBool(settings, "bPercentage:Main", True)
    MCM.SetModSettingBool(settings, "bLabel:Main", True)
    MCM.SetModSettingBool(settings, "bHeart:Main", True)
    MCM.SetModSettingBool(settings, "bDivisions:Main", True)
    MCM.SetModSettingBool(settings, "bSmooth:Main", True)
    MCM.SetModSettingBool(settings, "bPulse:Main", True)
    MCM.SetModSettingBool(settings, "bParticles:Main", True)
    MCM.SetModSettingBool(settings, "bLiquid:Main", True)
    MCM.SetModSettingBool(settings, "bAutoHide:Main", False)
    MCM.SetModSettingInt(settings, "iX:Main", 48)
    MCM.SetModSettingInt(settings, "iY:Main", 540)
    MCM.SetModSettingInt(settings, "iOrientation:Main", 0)
    MCM.SetModSettingInt(settings, "iStyle:Main", 0)
    MCM.SetModSettingInt(settings, "iVerticalX:Main", 48)
    MCM.SetModSettingInt(settings, "iVerticalY:Main", 380)
    MCM.SetModSettingInt(settings, "iOpacity:Main", 100)
    MCM.SetModSettingInt(settings, "iScale:Main", 100)
    MCM.SetModSettingInt(settings, "iColor:Main", 0)
    MCM.SetModSettingInt(settings, "iRed:Main", 238)
    MCM.SetModSettingInt(settings, "iGreen:Main", 119)
    MCM.SetModSettingInt(settings, "iBlue:Main", 153)
    MCM.SetModSettingInt(settings, "iThreshold:Main", 20)
    MCM.SetModSettingInt(settings, "iHideDelay:Main", 5)
    OnSettingChanged(settings, "")
    MCM.RefreshMenu()
EndFunction
