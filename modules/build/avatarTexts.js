// Резервные тексты из Items/Talents/Class/Avatar/Stances для запуска без игровых архивов.
export const avatarTexts = {
  "Earth2": [
    [
      "Борозда",
      "Герой раскалывает землю на расстоянии до <style:TT_MARK>$(AvRange)</style> м, нанося задетым врагам <atom><style:TT_MARK>$(AvValue)</style><image:physical_damage spaceb=0.5></atom> физического урона (от Силы). Каменная гряда преграждает путь врагам на <style:TT_MARK>2</style> сек. Союзники проходят сквозь неё.<br><style:TT_MARK>Состояние Аватара</style>: Дальность борозды удваивается."
    ],
    [
      "Furrow",
      "Splits the ground for up to <style:TT_MARK>$(AvRange)</style> m, dealing <style:TT_MARK>$(AvValue)</style> physical damage based on Strength. The ridge blocks enemies but lets allies pass. Avatar State doubles its range."
    ]
  ],
  "Earth3": [
    [
      "Валун",
      "Герой выбивает из земли валун и посылает его в указанного врага на расстоянии до <style:TT_MARK>$(AvRange)</style> м. Валун преследует цель, даже если она вышла из дальности, и наносит ей <atom><style:TT_MARK>$(AvValue)</style><image:physical_damage spaceb=0.5></atom> физического урона (от Силы). Другим врагам на пути урон не наносится.<br><style:TT_MARK>Состояние Аватара</style>: Дополнительные валуны летят в двух врагов в радиусе <style:TT_MARK>10</style> м от цели. В первую очередь выбираются герои; каждый враг получает не более одного попадания."
    ],
    [
      "Boulder",
      "Launches a boulder at an enemy up to <style:TT_MARK>$(AvRange)</style> m away. It follows the target beyond that range and deals <style:TT_MARK>$(AvValue)</style> physical damage based on Strength. In Avatar State, extra boulders seek nearby enemies, prioritising heroes."
    ]
  ],
  "Earth4": [
    [
      "Каменный заслон",
      "На <style:TT_MARK>6</style> сек. герой поднимает три плиты перед собой. Они защищают всю переднюю полусферу и делят общий запас прочности, суммарно до <style:TT_MARK>$(AvValue)</style> поглощённого урона (от Силы). Плиты разрушаются по мере расходования запаса.<br><style:TT_MARK>Состояние Аватара</style>: восемь плит защищают со всех сторон."
    ],
    [
      "Stone Barrier",
      "Raises plates that shield Avatar from the front. They share a capacity of <style:TT_MARK>$(AvValue)</style> damage based on Strength. In Avatar State they cover all directions."
    ]
  ],
  "Earth5": [
    [
      "Сдвиг плит",
      "Герой поднимает две гигантские плиты. Они подбрасывают задетых врагов и стягивают их к центру. При столкновении плиты наносят <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> физического урона (от Силы) и замедляют задетых врагов на <style:TT_MARK>70%</style> на <style:TT_MARK>2</style> сек.<br>После применения: выбранная стихия восстанавливается <style:TT_MARK>90 сек.</style>, остальные не менее <style:TT_MARK>25 сек.</style> Более долгие перезарядки сохраняются."
    ],
    [
      "Tectonic Shift",
      "Raises massive plates that knock enemies up and drag them towards the centre. When the plates collide, they deal <style:TT_MARK>$(AvValue)</style> physical damage based on Strength and slow enemies."
    ]
  ],
  "Earth_A1u": [
    [
      "Глубокий раскол",
      "Каменная борозда подбрасывает задетых врагов на <style:TT_MARK>0,7</style> сек."
    ],
    [
      "Deep Fracture",
      "Stone Furrow knocks enemies into the air."
    ]
  ],
  "Earth_A2u": [
    [
      "Сокрушительный бросок",
      "Валун оглушает цель на <style:TT_MARK>1</style> сек."
    ],
    [
      "Crushing Throw",
      "Boulder stuns its target."
    ]
  ],
  "Earth_A3u": [
    [
      "Базальтовая броня",
      "Прочность каждой плиты повышается на <style:TT_MARK>20%</style>. Время восстановления таланта сокращается с <style:TT_MARK>12</style> до <style:TT_MARK>9</style> сек."
    ],
    [
      "Basalt Armour",
      "Strengthens each plate and reduces the cooldown."
    ]
  ],
  "Earth_A4_2u": [
    [
      "Тектонический разлом",
      "Враги между плитами и на самих плитах получают на <style:TT_MARK>20%</style> больше урона от таланта <style:TT_MARK>Сдвиг плит</style>."
    ],
    [
      "Tectonic Rift",
      "Enemies on or between the plates take more damage from Tectonic Shift."
    ]
  ],
  "Water2": [
    [
      "Ледяной венец",
      "Через <style:TT_MARK>0,8</style> сек. в указанной области вырастают ледяные шипы. Они наносят врагам в радиусе <style:TT_MARK>5</style> м <atom><style:TT_MARK>$(AvValue)</style><image:energy_damage spaceb=0.5></atom> магического урона (от Разума) и замедляют их на <style:TT_MARK>30%</style> на <style:TT_MARK>3</style> сек.<br><style:TT_MARK>Состояние Аватара</style>: Шипы остаются на <style:TT_MARK>5</style> сек. Каждые <style:TT_MARK>0,5</style> сек. враг, двигавшийся среди шипов своими силами, получает <style:TT_MARK>10%</style> исходного урона. Вынужденное перемещение не считается."
    ],
    [
      "Ice Crown",
      "After a short delay, ice spikes erupt, dealing <style:TT_MARK>$(AvValue)</style> magic damage based on Intellect and slowing nearby enemies. In Avatar State the spikes linger."
    ]
  ],
  "Water3": [
    [
      "Водяные щупальца",
      "Щупальца распределяют четыре удара между указанным врагом и соседними врагами в радиусе <style:TT_MARK>5</style> м (до четырёх целей, герои в приоритете). Суммарный урон серии: <atom><style:TT_MARK>$(AvValue)</style><image:energy_damage spaceb=0.5></atom> магического урона от наибольшего из Силы и Разума. При первом попадании за применение Аватар восстанавливает <style:TT_MARK>$(AvHeal)</style> здоровья. Лечение не зависит от фактически нанесённого урона, не повторяется в следующих сериях и не складывается с пассивным исцелением Воды.<br><style:TT_MARK>Состояние Аватара</style>: После первой серии щупальца бьют ещё <style:TT_MARK>2</style> раза по четыре удара. Если цель недоступна, они выбирают новую цель и врагов рядом с ней; в первую очередь выбираются герои."
    ],
    [
      "Water Tentacles",
      "Tentacles divide their strikes between the target and nearby enemies, prioritising heroes. The sequence deals a total of <style:TT_MARK>$(AvValue)</style> magic damage. The first hit restores <style:TT_MARK>$(AvHeal)</style> Health once. Avatar State unleashes additional volleys."
    ]
  ],
  "Water4": [
    [
      "Водяная сфера",
      "На <style:TT_MARK>6</style> сек. водяной шар поглощает до <style:TT_MARK>$(AvValue)</style> урона (от Разума). Когда шар разбивается или истекает время, он наносит врагам в радиусе <style:TT_MARK>5</style> м магический урон, равный поглощённому. Без поглощения урона шар стекает на землю.<br><style:TT_MARK>Состояние Аватара</style>: Прочность шара и урон осколков повышаются на <style:TT_MARK>20%</style>. Взрыв не наносит больше урона, чем прочность шара, и обездвиживает врагов на <style:TT_MARK>1</style> сек."
    ],
    [
      "Water Sphere",
      "The sphere absorbs up to <style:TT_MARK>$(AvValue)</style> damage based on Intellect. When it breaks or expires, it deals the absorbed damage as magic damage to nearby enemies. An unused sphere drains harmlessly."
    ]
  ],
  "Water5": [
    [
      "Водоворот",
      "В указанной точке на <style:TT_MARK>4</style> сек. возникает водоворот радиусом <style:TT_MARK>8</style> м. Он стягивает врагов к центру и наносит до <style:TT_MARK>6</style> ударов с интервалом <style:TT_MARK>0,5</style> сек. Урон каждого удара: <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> магического урона (от Разума). Через <style:TT_MARK>2</style> сек. после появления водоворота все враги в зоне, включая вошедших позже, не могут применять таланты, пока не выйдут из неё или пока водоворот не исчезнет.<br>После применения: выбранная стихия восстанавливается <style:TT_MARK>90 сек.</style>, остальные не менее <style:TT_MARK>25 сек.</style> Более долгие перезарядки сохраняются."
    ],
    [
      "Whirlpool",
      "A whirlpool pulls enemies towards its centre, dealing <style:TT_MARK>$(AvValue)</style> magic damage per hit based on Intellect. After a short delay, enemies inside are silenced until they leave or the whirlpool vanishes."
    ]
  ],
  "Water_A1u": [
    [
      "Леденящая рана",
      "Ледяной венец снижает восстановление Здоровья задетых врагов на <style:TT_MARK>50%</style> на <style:TT_MARK>3</style> сек."
    ],
    [
      "Chilling Wound",
      "Ice Crown reduces Health recovery for enemies hit."
    ]
  ],
  "Water_A2u": [
    [
      "Обратное течение",
      "Первая серия щупалец притягивает каждого задетого врага к герою один раз, на расстояние до <style:TT_MARK>4</style> м."
    ],
    [
      "Undertow",
      "The first tentacle volley pulls each enemy hit towards Avatar once."
    ]
  ],
  "Water_A3u": [
    [
      "Морозная оболочка",
      "Прочность Водяной сферы увеличивается на <style:TT_MARK>20%</style>. Время восстановления сокращается с <style:TT_MARK>12</style> до <style:TT_MARK>9</style> сек."
    ],
    [
      "Frost Shell",
      "Increases Water Sphere capacity and reduces its cooldown."
    ]
  ],
  "Water_A4_2u": [
    [
      "Морская пучина",
      "Каждый удар таланта <style:TT_MARK>Водоворот</style> наносит на <style:TT_MARK>20%</style> больше урона."
    ],
    [
      "Ocean Depths",
      "Each hit of Whirlpool deals more damage."
    ]
  ],
  "Air2": [
    [
      "Шаг ветра",
      "Герой совершает рывок на расстояние до <style:TT_MARK>$(AvRange)</style> м, нанося задетым врагам <atom><style:TT_MARK>$(AvValue)</style><image:physical_damage spaceb=0.5></atom> физического урона (от Силы). Каждый враг получает урон не более одного раза: на пути или в радиусе <style:TT_MARK>4</style> м от точки перед героем. Дальность задаётся кликом: от трети до максимума. Клик за пределами дальности даёт рывок на максимум. Столкнувшись с препятствием, герой останавливается.<br><style:TT_MARK>Состояние Аватара</style>: Дальность рывка увеличивается на <style:TT_MARK>50%</style>."
    ],
    [
      "Wind Step",
      "Dashes up to <style:TT_MARK>$(AvRange)</style> m, dealing <style:TT_MARK>$(AvValue)</style> physical damage based on Strength to each enemy hit along the path or at the end. Obstacles stop the dash. Avatar State increases its range."
    ]
  ],
  "Air3": [
    [
      "Встречный фронт",
      "Герой пускает расширяющуюся волну на расстояние до <style:TT_MARK>$(AvRange)</style> м, нанося врагам <atom><style:TT_MARK>$(AvValue)</style><image:physical_damage spaceb=0.5></atom> физического урона (от Силы). В первой половине пути урон составляет <atom><style:TT_MARK>$(AvOther)</style><image:physical_damage spaceb=0.5></atom>, а задетые враги не могут применять таланты в течение <style:TT_MARK>1,5</style> сек.<br><style:TT_MARK>Состояние Аватара</style>: Через <style:TT_MARK>0,5</style> сек. после выпуска и до истечения <style:TT_MARK>4</style> сек. с выпуска можно повторно нажать талант без прицеливания и затрат Энергии. Обратная волна притягивает врагов на расстояние до <style:TT_MARK>3</style> м; урона нет."
    ],
    [
      "Headwind",
      "Sends an expanding wave up to <style:TT_MARK>$(AvRange)</style> m, dealing <style:TT_MARK>$(AvValue)</style> physical damage based on Strength. In the first half of its path it deals <style:TT_MARK>$(AvOther)</style> damage and silences enemies. In Avatar State, cast again for free to pull enemies back without dealing damage."
    ]
  ],
  "Air4": [
    [
      "Воздушная дымка",
      "Герой становится невидимым на <style:TT_MARK>3</style> сек. Если в радиусе <style:TT_MARK>10</style> м есть вражеский герой, дымка сразу рассеивается. Крипы не рассеивают дымку.<br>Атака или применение другого таланта прерывает маскировку.<br><style:TT_MARK>Состояние Аватара</style>: пока действует маскировка, Скорость передвижения повышена на <style:TT_MARK>50%</style> не более чем на <style:TT_MARK>3</style> сек."
    ],
    [
      "Air Mist",
      "Becomes invisible until an enemy hero draws near, Avatar attacks or he casts another talent. Creeps do not dispel the mist. Avatar State also increases movement speed while concealed."
    ]
  ],
  "Air5Alt": [
    [
      "Смерч",
      "В указанной точке на <style:TT_MARK>7</style> сек возникает смерч. В радиусе <style:TT_MARK>12</style> м он выбирает и преследует ближайшего видимого вражеского героя, а если героев нет, то солдата.<br>Раз в <style:TT_MARK>0,2</style> сек враги в радиусе <style:TT_MARK>3</style> м получают от <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvOther)</style></atom> до <atom><image:physical_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Силы). Их Скорость снижается на <style:TT_MARK>15–50%</style>. Чем ближе враг к центру, тем сильнее оба эффекта.<br>После применения: выбранная стихия восстанавливается <style:TT_MARK>90 сек.</style>, остальные не менее <style:TT_MARK>25 сек.</style> Более долгие перезарядки сохраняются."
    ],
    [
      "Tornado",
      "A tornado pursues the nearest visible enemy hero, or a soldier if no hero is available. It slows enemies and repeatedly deals <style:TT_MARK>$(AvOther)</style> to <style:TT_MARK>$(AvValue)</style> damage based on Strength. Both effects grow stronger near the centre."
    ]
  ],
  "Air_A1u": [
    [
      "Второе дыхание",
      "В течение <style:TT_MARK>4</style> сек. после рывка герой может совершить второй рывок. Он не наносит урона и не требует Энергии."
    ],
    [
      "Second Wind",
      "After dashing you can dash again without spending Energy or dealing damage."
    ]
  ],
  "Air_A2u": [
    [
      "Двойная сила",
      "В стойке Воздуха это улучшение не даёт дополнительного эффекта. При смене стихии изучать его заново не нужно."
    ],
    [
      "Double Power",
      "This upgrade has no extra effect in Air Stance. It stays learned when you change elements."
    ]
  ],
  "Air_A3u": [
    [
      "Неуловимость",
      "Воздушная дымка длится до <style:TT_MARK>3,6</style> сек. и по-прежнему рассеивается рядом с вражеским героем. Время восстановления сокращается с <style:TT_MARK>12</style> до <style:TT_MARK>9</style> сек."
    ],
    [
      "Elusiveness",
      "Air Mist lasts longer and recharges faster. Nearby enemy heroes still dispel it."
    ]
  ],
  "Air_A4_2u": [
    [
      "Ярость бури",
      "Увеличивает урон таланта <style:TT_MARK>Смерч</style> на <style:TT_MARK>20%</style> по всей области действия."
    ],
    [
      "Storm Fury",
      "Increases Tornado damage throughout its area."
    ]
  ],
  "Fire2": [
    [
      "Испепеление",
      "Герой до <style:TT_MARK>4</style> сек. направляет поток пламени курсором. Враги сразу получают <atom><style:TT_MARK>$(AvValue)</style><image:energy_damage spaceb=0.5></atom> магического урона (от Разума) и продолжают получать этот урон каждые <style:TT_MARK>0,5</style> сек. в течение <style:TT_MARK>3</style> сек. Попадания обновляют горение, не создавая нового эффекта. За каждую полную секунду попаданий урон горения растёт примерно на <style:TT_MARK>14%</style> от базового, до трёх раз.<br>Герой движется на <style:TT_MARK>30%</style> медленнее и не может атаковать. Другой талант или смена стихии прерывает поток.<br><style:TT_MARK>Состояние Аватара</style>: Дальность потока увеличивается на <style:TT_MARK>35%</style>, ширина — на <style:TT_MARK>50%</style>."
    ],
    [
      "Incinerate",
      "Aim a stream of fire with the cursor. It inflicts <style:TT_MARK>$(AvValue)</style> magic damage based on Intellect and refreshes the burn. Sustained hits increase burn damage. Avatar moves more slowly and cannot attack. Casting another talent or changing elements interrupts the stream. Avatar State increases range and width."
    ]
  ],
  "Fire3": [
    [
      "Огненная плеть",
      "Герой на <style:TT_MARK>5</style> сек. отмечает врага. Плеть связывает его с ближайшим противником в радиусе <style:TT_MARK>7</style> м. Если второй цели пока нет, плеть ждёт её появления. Герои выбираются в первую очередь. Плеть мешает связанным врагам расходиться, но не тащит их друг за другом. На расстоянии более <style:TT_MARK>11,05</style> м связь обрывается.<br><style:TT_MARK>Состояние Аватара</style>: Плеть связывает до <style:TT_MARK>3</style> врагов.<br><style:TT_MARK>С улучшением</style>: при разрыве от натяжения плеть наносит каждой цели <atom><style:TT_MARK>$(AvValue)</style><image:energy_damage spaceb=0.5></atom> магического урона (от Разума)."
    ],
    [
      "Fire Lash",
      "Marks an enemy and links them to the nearest other enemy, prioritising heroes. The lash slows enemies moving apart and snaps if stretched too far. Avatar State lets it link more targets. When upgraded, snapping deals <style:TT_MARK>$(AvValue)</style> magic damage based on Intellect to each target."
    ]
  ],
  "Fire4": [
    [
      "Ответная молния",
      "На <style:TT_MARK>1,5</style> сек. герой принимает молнию. Первый удар вражеского героя поглощается в пределах <style:TT_MARK>$(AvValue)</style> урона (от Разума). Герой наносит нападающему <atom><style:TT_MARK>$(AvOther)</style><image:energy_damage spaceb=0.5></atom> магического урона (от Разума) и оглушает его на <style:TT_MARK>0,2</style> сек. Удары крипов не расходуют защиту.<br><style:TT_MARK>Состояние Аватара</style>: Каждый нападающий герой получает ответ один раз; запас поглощения общий."
    ],
    [
      "Retaliatory Lightning",
      "Absorbs up to <style:TT_MARK>$(AvValue)</style> damage from an enemy hero and retaliates with a stun and <style:TT_MARK>$(AvOther)</style> magic damage, both based on Intellect. Creeps do not trigger it. Avatar State allows a response to each attacking hero, using a shared shield."
    ]
  ],
  "Fire5": [
    [
      "Небесный луч",
      "Через <style:TT_MARK>0,8</style> сек в указанную точку на карте бьёт огненный луч. В течение <style:TT_MARK>4</style> сек луч следует за курсором, нанося врагам в области действия <atom><image:energy_damage spaceb=0.5><style:TT_MARK>$(AvValue)</style></atom> урона (от Разума) раз в <style:TT_MARK>0,2</style> сек. Всего до <style:TT_MARK>20</style> ударов.<br>Во время действия герой стоит на месте. Приказ двигаться или остановиться прерывает луч.<br>Пока луч действует, он открывает обзор команде героя в радиусе <style:TT_MARK>5</style> вокруг точки попадания.<br>После применения: выбранная стихия восстанавливается <style:TT_MARK>90 сек.</style>, остальные не менее <style:TT_MARK>25 сек.</style> Более долгие перезарядки сохраняются."
    ],
    [
      "Sky Beam",
      "A beam strikes the target point, follows the cursor and repeatedly deals <style:TT_MARK>$(AvValue)</style> damage based on Intellect. It grants vision around the impact point. Moving or issuing a stop order ends the beam."
    ]
  ],
  "Fire_A1u": [
    [
      "Жар горнила",
      "За каждую полную секунду под потоком огня урон от горения повышается на <style:TT_MARK>15%</style>. Повышенный урон сохраняется до конца горения."
    ],
    [
      "Furnace Heat",
      "Sustained exposure to the stream increases burn damage until the effect expires."
    ]
  ],
  "Fire_A2u": [
    [
      "Обжигающий хлёст",
      "При разрыве от натяжения плеть лопается посередине и хлещет каждую связанную цель один раз. Если срок действия закончился, удара нет."
    ],
    [
      "Scorching Lash",
      "When stretched too far, the lash snaps and hits each linked enemy once. It deals no damage if it expires naturally."
    ]
  ],
  "Fire_A3u": [
    [
      "Грозовой разряд",
      "Ответная молния поглощает и наносит на <style:TT_MARK>20%</style> больше урона. Время восстановления сокращается с <style:TT_MARK>12</style> до <style:TT_MARK>9</style> сек."
    ],
    [
      "Thunderbolt",
      "Retaliatory Lightning absorbs and deals more damage and recharges faster."
    ]
  ],
  "Fire_A4_2u": [
    [
      "Гнев небес",
      "Каждый удар таланта <style:TT_MARK>Небесный луч</style> наносит на <style:TT_MARK>20%</style> больше урона."
    ],
    [
      "Wrath of the Heavens",
      "Each hit of Sky Beam deals more damage."
    ]
  ]
};
