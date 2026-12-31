// Резервные тексты из Items/Talents/Class/Avatar/Stances для запуска без игровых архивов.
export const avatarTexts = {
  "Earth2": [
    [
      "Борозда",
      "Герой поднимает каменную гряду длиной до <style:TT_MARK>$(AvRange)</style> м, нанося врагам <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Силы)<if=talent.if.Avatar_A1u>, подбрасывая их на <style:TT_MARK>0,7</style> сек</if> и преграждая им путь на <style:TT_MARK>2</style> сек.$(TTline)<style:TT_AvatarState>Состояние Аватара — Длина гряды удваивается.</style>"
    ],
    [
      "Furrow",
      "Raises a stone ridge up to <style:TT_MARK>$(AvRange)</style> m long, dealing <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Strength)<if=talent.if.Avatar_A1u>, knocking them up for <style:TT_MARK>0.7</style> sec</if> and blocking enemies for <style:TT_MARK>2</style> sec.$(TTline)<style:TT_AvatarState>Avatar State — Doubles the ridge length.</style>"
    ]
  ],
  "Earth3": [
    [
      "Валун",
      "Герой бросает во врага на расстоянии до <style:TT_MARK>$(AvRange)</style> м валун, наносящий <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Силы)<if=talent.if.Avatar_A2u> и оглушающий его на <style:TT_MARK>1</style> сек</if>.$(TTline)<style:TT_AvatarState>Состояние Аватара — Валуны поражают ещё до <style:TT_MARK>2</style> врагов в радиусе <style:TT_MARK>10</style> м от цели.</style>"
    ],
    [
      "Boulder",
      "Hurls a boulder at an enemy up to <style:TT_MARK>$(AvRange)</style> m away, dealing <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Strength)<if=talent.if.Avatar_A2u> and stunning it for <style:TT_MARK>1</style> sec</if>.$(TTline)<style:TT_AvatarState>Avatar State — Hits up to <style:TT_MARK>2</style> more enemies within <style:TT_MARK>10</style> m of the target.</style>"
    ]
  ],
  "Earth4": [
    [
      "Каменный заслон",
      "На <style:TT_MARK>6</style> сек герой поднимает плиты, поглощающие до <style:TT_MARK>$(AvValue)</style> урона спереди (от Силы).$(TTline)<style:TT_AvatarState>Состояние Аватара — Плиты защищают со всех сторон.</style>"
    ],
    [
      "Stone Barrier",
      "Raises slabs that absorb up to <style:TT_MARK>$(AvValue)</style> frontal damage (Strength) for <style:TT_MARK>6</style> sec.$(TTline)<style:TT_AvatarState>Avatar State — Protects from all directions.</style>"
    ]
  ],
  "Earth5": [
    [
      "Сдвиг плит",
      "Плиты подбрасывают врагов и стягивают их к центру. При столкновении наносят <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Силы) и замедляют врагов на <style:TT_MARK>70%</style> на <style:TT_MARK>2</style> сек.<br>Восстановление других высших талантов — не менее <style:TT_MARK>25</style> сек."
    ],
    [
      "Tectonic Shift",
      "Slabs knock enemies up and pull them to the centre. On impact they deal <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Strength) and slow enemies by <style:TT_MARK>70%</style> for <style:TT_MARK>2</style> sec.<br>Other ultimates cool down for at least <style:TT_MARK>25</style> sec."
    ]
  ],
  "Earth_A1u": [
    [
      "Глубокий раскол",
      "Борозда подбрасывает врагов на <style:TT_MARK>0,7</style> сек."
    ],
    [
      "Deep Fracture",
      "The ridge knocks enemies up for <style:TT_MARK>0.7</style> sec."
    ]
  ],
  "Earth_A2u": [
    [
      "Сокрушительный бросок",
      "Валун оглушает врага на <style:TT_MARK>1</style> сек."
    ],
    [
      "Crushing Throw",
      "The boulder stuns its target for <style:TT_MARK>1</style> sec."
    ]
  ],
  "Earth_A3u": [
    [
      "Базальтовая броня",
      "Прочность Каменного заслона увеличивается на <style:TT_MARK>20%</style>. Время восстановления сокращается до <style:TT_MARK>9</style> сек."
    ],
    [
      "Basalt Armour",
      "Increases slab capacity by <style:TT_MARK>20%</style> and reduces cooldown to <style:TT_MARK>9</style> sec."
    ]
  ],
  "Earth_A4_2u": [
    [
      "Тектонический разлом",
      "Сдвиг плит наносит на <style:TT_MARK>20%</style> больше урона."
    ],
    [
      "Tectonic Rift",
      "Increases slab damage by <style:TT_MARK>20%</style>."
    ]
  ],
  "Water2": [
    [
      "Ледяной венец",
      "Через <style:TT_MARK>0,8</style> сек ледяные шипы наносят врагам в радиусе <style:TT_MARK>5</style> м <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Разума) и замедляют на <style:TT_MARK>30%</style> на <style:TT_MARK>3</style> сек<if=talent.if.Avatar_A1u>, а также снижают восстановление Здоровья на <style:TT_MARK>50%</style> на <style:TT_MARK>3</style> сек</if>.$(TTline)<style:TT_AvatarState>Состояние Аватара — Шипы остаются на <style:TT_MARK>5</style> сек. Движущиеся враги получают <style:TT_MARK>10%</style> урона шипов каждые <style:TT_MARK>0,5</style> сек.</style>"
    ],
    [
      "Ice Crown",
      "After <style:TT_MARK>0.8</style> sec, ice spikes deal <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Intellect) within <style:TT_MARK>5</style> m and slow enemies by <style:TT_MARK>30%</style> for <style:TT_MARK>3</style> sec<if=talent.if.Avatar_A1u> and reduce healing by <style:TT_MARK>50%</style> for <style:TT_MARK>3</style> sec</if>.$(TTline)<style:TT_AvatarState>Avatar State — Spikes linger for <style:TT_MARK>5</style> sec. Moving enemies take <style:TT_MARK>10%</style> of the initial damage every <style:TT_MARK>0.5</style> sec.</style>"
    ]
  ],
  "Water3": [
    [
      "Водяные щупальца",
      "Щупальца распределяют <style:TT_MARK>4</style> удара между врагами в радиусе <style:TT_MARK>5</style> м, нанося всего <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от наибольшего из Силы и Разума). Первый удар восстанавливает герою <style:TT_MARK>$(AvHeal)</style> Здоровья (от наибольшего из Силы и Разума).<if=talent.if.Avatar_A2u> Первая серия ударов притягивает врагов к герою на расстояние до <style:TT_MARK>4</style> м.</if>$(TTline)<style:TT_AvatarState>Состояние Аватара — Щупальца повторяют серию ещё <style:TT_MARK>2</style> раза.</style>"
    ],
    [
      "Water Tentacles",
      "Tentacles split <style:TT_MARK>4</style> hits among enemies within <style:TT_MARK>5</style> m, dealing <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> total damage (based on the higher of Strength and Intellect). The first hit restores <style:TT_MARK>$(AvHeal)</style> Health (based on the higher of Strength and Intellect).<if=talent.if.Avatar_A2u> The first series pulls enemies up to <style:TT_MARK>4</style> m towards the hero.</if>$(TTline)<style:TT_AvatarState>Avatar State — Repeats the series <style:TT_MARK>2</style> more times.</style>"
    ]
  ],
  "Water4": [
    [
      "Водяная сфера",
      "Сфера поглощает до <style:TT_MARK>$(AvValue)</style> урона (от Разума) за <style:TT_MARK>6</style> сек. Затем наносит столько же магического урона врагам в радиусе <style:TT_MARK>5</style> м.$(TTline)<style:TT_AvatarState>Состояние Аватара — Прочность и урон сферы растут на <style:TT_MARK>20%</style>. Взрыв обездвиживает врагов на <style:TT_MARK>1</style> сек.</style>"
    ],
    [
      "Water Sphere",
      "The sphere absorbs up to <style:TT_MARK>$(AvValue)</style> damage (Intellect) for <style:TT_MARK>6</style> sec. When it ends, enemies within <style:TT_MARK>5</style> m take the absorbed damage as magic damage.$(TTline)<style:TT_AvatarState>Avatar State — Increases capacity and damage by <style:TT_MARK>20%</style>. The blast roots enemies for <style:TT_MARK>1</style> sec.</style>"
    ]
  ],
  "Water5": [
    [
      "Водоворот",
      "Водоворот стягивает врагов в радиусе <style:TT_MARK>8</style> м и за <style:TT_MARK>4</style> сек наносит до <style:TT_MARK>6</style> ударов по <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Разума). Через <style:TT_MARK>2</style> сек запрещает применять таланты в области действия.<br>Восстановление других высших талантов — не менее <style:TT_MARK>25</style> сек."
    ],
    [
      "Whirlpool",
      "Pulls enemies within <style:TT_MARK>8</style> m to the centre for <style:TT_MARK>4</style> sec, hitting up to <style:TT_MARK>6</style> times for <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Intellect) each. After <style:TT_MARK>2</style> sec, enemies inside are silenced.<br>Other ultimates cool down for at least <style:TT_MARK>25</style> sec."
    ]
  ],
  "Water_A1u": [
    [
      "Леденящая рана",
      "Ледяной венец снижает восстановление Здоровья врагов на <style:TT_MARK>50%</style> на <style:TT_MARK>3</style> сек."
    ],
    [
      "Chilling Wound",
      "Ice spikes reduce enemy healing by <style:TT_MARK>50%</style> for <style:TT_MARK>3</style> sec."
    ]
  ],
  "Water_A2u": [
    [
      "Обратное течение",
      "Первая серия ударов щупалец притягивает врагов к герою на расстояние до <style:TT_MARK>4</style> м."
    ],
    [
      "Undertow",
      "The first series of tentacle strikes pulls enemies up to <style:TT_MARK>4</style> m towards the hero."
    ]
  ],
  "Water_A3u": [
    [
      "Морозная оболочка",
      "Прочность Водяной сферы увеличивается на <style:TT_MARK>20%</style>. Время восстановления сокращается до <style:TT_MARK>9</style> сек."
    ],
    [
      "Frost Shell",
      "Increases sphere capacity by <style:TT_MARK>20%</style> and reduces cooldown to <style:TT_MARK>9</style> sec."
    ]
  ],
  "Water_A4_2u": [
    [
      "Морская пучина",
      "Водоворот наносит на <style:TT_MARK>20%</style> больше урона."
    ],
    [
      "Ocean Depths",
      "Increases whirlpool damage by <style:TT_MARK>20%</style>."
    ]
  ],
  "Air2": [
    [
      "Шаг ветра",
      "Герой совершает рывок на расстояние до <style:TT_MARK>$(AvRange)</style> м, нанося врагам на пути и в конце рывка <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Силы).<if=talent.if.Avatar_A1u> В течение <style:TT_MARK>4</style> сек можно повторить рывок без затрат Энергии и без урона.</if>$(TTline)<style:TT_AvatarState>Состояние Аватара — Дальность рывка увеличивается на <style:TT_MARK>50%</style>.</style>"
    ],
    [
      "Wind Step",
      "Dashes up to <style:TT_MARK>$(AvRange)</style> m, dealing <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Strength) to enemies along the path and at the destination.<if=talent.if.Avatar_A1u> Recast within <style:TT_MARK>4</style> sec to dash again without spending Energy or dealing damage.</if>$(TTline)<style:TT_AvatarState>Avatar State — Increases dash range by <style:TT_MARK>50%</style>.</style>"
    ]
  ],
  "Air3": [
    [
      "Встречный фронт",
      "Волна проходит до <style:TT_MARK>$(AvRange)</style> м и наносит <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Силы). На первой половине пути наносит <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvOther)</style></atom> урона и запрещает применять таланты на <style:TT_MARK>1,5</style> сек.$(TTline)<style:TT_AvatarState>Состояние Аватара — В течение <style:TT_MARK>4</style> сек можно выпустить обратную волну. Она притягивает врагов на <style:TT_MARK>3</style> м без урона.</style>"
    ],
    [
      "Headwind",
      "Sends a wave up to <style:TT_MARK>$(AvRange)</style> m, dealing <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Strength). In the first half of its path it deals <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvOther)</style></atom> damage and silences for <style:TT_MARK>1.5</style> sec.$(TTline)<style:TT_AvatarState>Avatar State — Recast within <style:TT_MARK>4</style> sec to pull enemies back <style:TT_MARK>3</style> m without dealing damage.</style>"
    ]
  ],
  "Air4": [
    [
      "Воздушная дымка",
      "Герой становится невидимым на <if=talent.if.Avatar_A3u><style:TT_MARK>3,6</style><else><style:TT_MARK>3</style></if> сек. Атака, применение таланта или вражеский герой в радиусе <style:TT_MARK>10</style> м рассеивают дымку.$(TTline)<style:TT_AvatarState>Состояние Аватара — В дымке Скорость увеличивается на <style:TT_MARK>50%</style> на срок до <style:TT_MARK>3</style> сек.</style>"
    ],
    [
      "Air Mist",
      "Turns invisible for <if=talent.if.Avatar_A3u><style:TT_MARK>3.6</style><else><style:TT_MARK>3</style></if> sec. Attacking, using a talent or having an enemy hero within <style:TT_MARK>10</style> m breaks invisibility.$(TTline)<style:TT_AvatarState>Avatar State — Increases Speed by <style:TT_MARK>50%</style> for up to <style:TT_MARK>3</style> sec while hidden.</style>"
    ]
  ],
  "Air5Alt": [
    [
      "Смерч",
      "Смерч преследует врага <style:TT_MARK>7</style> сек. Каждые <style:TT_MARK>0,2</style> сек наносит врагам в радиусе <style:TT_MARK>3</style> м от <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvOther)</style></atom> до <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Силы) и замедляет на <style:TT_MARK>15–50%</style>. Чем ближе к центру, тем сильнее эффект.<br>Восстановление других высших талантов — не менее <style:TT_MARK>25</style> сек."
    ],
    [
      "Tornado",
      "The tornado pursues an enemy for <style:TT_MARK>7</style> sec. Every <style:TT_MARK>0.2</style> sec it deals <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvOther)</style></atom> to <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Strength) within <style:TT_MARK>3</style> m and slows enemies by <style:TT_MARK>15–50%</style>. Both effects grow stronger near the centre.<br>Other ultimates cool down for at least <style:TT_MARK>25</style> sec."
    ]
  ],
  "Air_A1u": [
    [
      "Второе дыхание",
      "В течение <style:TT_MARK>4</style> сек Шаг ветра можно повторить без затрат Энергии. Второй рывок не наносит урона."
    ],
    [
      "Second Wind",
      "Recast within <style:TT_MARK>4</style> sec to dash again at no Energy cost. The second dash deals no damage."
    ]
  ],
  "Air_A2u": [
    [
      "Двойная сила",
      "Не влияет на Встречный фронт."
    ],
    [
      "Double Power",
      "Has no effect on the air wave."
    ]
  ],
  "Air_A3u": [
    [
      "Неуловимость",
      "Воздушная дымка действует <style:TT_MARK>3,6</style> сек. Время восстановления сокращается до <style:TT_MARK>9</style> сек."
    ],
    [
      "Elusiveness",
      "Mist lasts <style:TT_MARK>3.6</style> sec. Cooldown is reduced to <style:TT_MARK>9</style> sec."
    ]
  ],
  "Air_A4_2u": [
    [
      "Ярость бури",
      "Смерч наносит на <style:TT_MARK>20%</style> больше урона."
    ],
    [
      "Storm Fury",
      "Increases tornado damage by <style:TT_MARK>20%</style>."
    ]
  ],
  "Fire2": [
    [
      "Испепеление",
      "Герой до <style:TT_MARK>4</style> сек направляет пламя курсором. Враги горят <style:TT_MARK>3</style> сек, получая <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Разума) каждые <style:TT_MARK>0,5</style> сек. <if=talent.if.Avatar_A1u>Каждая секунда под потоком огня увеличивает урон горения на <style:TT_MARK>15%</style>.<else>Чем дольше враг в огне, тем выше урон.</if> Герой не атакует и движется на <style:TT_MARK>30%</style> медленнее.$(TTline)<style:TT_AvatarState>Состояние Аватара — Дальность растёт на <style:TT_MARK>35%</style>, ширина — на <style:TT_MARK>50%</style>.</style>"
    ],
    [
      "Incinerate",
      "Directs fire with the cursor for up to <style:TT_MARK>4</style> sec. Enemies burn for <style:TT_MARK>3</style> sec, taking <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Intellect) every <style:TT_MARK>0.5</style> sec. <if=talent.if.Avatar_A1u>Each full second in the flames increases burn damage by <style:TT_MARK>15%</style>.<else>Longer exposure increases damage.</if> The hero cannot attack and moves <style:TT_MARK>30%</style> slower.$(TTline)<style:TT_AvatarState>Avatar State — Increases range by <style:TT_MARK>35%</style> and width by <style:TT_MARK>50%</style>.</style>"
    ]
  ],
  "Fire3": [
    [
      "Огненная плеть",
      "Плеть на <style:TT_MARK>5</style> сек связывает цель с ближайшим врагом в радиусе <style:TT_MARK>7</style> м. Чем дальше они расходятся, тем сильнее замедляются. На расстоянии свыше <style:TT_MARK>11,05</style> м плеть рвётся<if=talent.if.Avatar_A2u> и наносит каждой цели по <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Разума)</if>.$(TTline)<style:TT_AvatarState>Состояние Аватара — Плеть связывает до <style:TT_MARK>3</style> врагов.</style>"
    ],
    [
      "Fire Lash",
      "Binds the target to the nearest enemy within <style:TT_MARK>7</style> m for <style:TT_MARK>5</style> sec. Moving apart slows them more until the lash snaps beyond <style:TT_MARK>11.05</style> m<if=talent.if.Avatar_A2u> and deals <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Intellect) to each target</if>.$(TTline)<style:TT_AvatarState>Avatar State — Binds up to <style:TT_MARK>3</style> enemies.</style>"
    ]
  ],
  "Fire4": [
    [
      "Ответная молния",
      "В течение <style:TT_MARK>1,5</style> сек герой поглощает до <style:TT_MARK>$(AvValue)</style> урона от первого удара вражеского героя. В ответ наносит <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvOther)</style></atom> урона (от Разума) и оглушает на <style:TT_MARK>0,2</style> сек.$(TTline)<style:TT_AvatarState>Состояние Аватара — Молния поражает каждого нападающего героя один раз.</style>"
    ],
    [
      "Retaliatory Lightning",
      "For <style:TT_MARK>1.5</style> sec, absorbs up to <style:TT_MARK>$(AvValue)</style> damage from the first enemy hero to hit you. Lightning deals <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvOther)</style></atom> damage (Intellect) in return and stuns for <style:TT_MARK>0.2</style> sec.$(TTline)<style:TT_AvatarState>Avatar State — Strikes each attacking hero once.</style>"
    ]
  ],
  "Fire5": [
    [
      "Небесный луч",
      "Через <style:TT_MARK>0,8</style> сек луч следует за курсором в течение <style:TT_MARK>4</style> сек, открывает обзор и наносит врагам <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Разума) каждые <style:TT_MARK>0,2</style> сек. Движение прерывает действие таланта.<br>Восстановление других высших талантов — не менее <style:TT_MARK>25</style> сек."
    ],
    [
      "Sky Beam",
      "After <style:TT_MARK>0.8</style> sec, a beam follows the cursor for <style:TT_MARK>4</style> sec, granting vision and dealing <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> damage (Intellect) every <style:TT_MARK>0.2</style> sec. Moving ends the effect.<br>Other ultimates cool down for at least <style:TT_MARK>25</style> sec."
    ]
  ],
  "Fire_A1u": [
    [
      "Жар горнила",
      "Каждая секунда под потоком огня увеличивает урон горения на <style:TT_MARK>15%</style>."
    ],
    [
      "Furnace Heat",
      "Each full second in the flames increases burn damage by <style:TT_MARK>15%</style>."
    ]
  ],
  "Fire_A2u": [
    [
      "Обжигающий хлёст",
      "Если враги разрывают Огненную плеть, каждая цель получает урон."
    ],
    [
      "Scorching Lash",
      "When enemies break the lash by moving apart, each takes damage."
    ]
  ],
  "Fire_A3u": [
    [
      "Грозовой разряд",
      "Ответная молния поглощает и наносит на <style:TT_MARK>20%</style> больше урона. Время восстановления сокращается до <style:TT_MARK>9</style> сек."
    ],
    [
      "Thunderbolt",
      "Increases absorption and lightning damage by <style:TT_MARK>20%</style> and reduces cooldown to <style:TT_MARK>9</style> sec."
    ]
  ],
  "Fire_A4_2u": [
    [
      "Гнев небес",
      "Небесный луч наносит на <style:TT_MARK>20%</style> больше урона."
    ],
    [
      "Wrath of the Heavens",
      "Increases beam damage by <style:TT_MARK>20%</style>."
    ]
  ]
};
