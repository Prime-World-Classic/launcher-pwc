// Разговор с Astra голосом (владелец 10.11: «заготовки + сверху нейронка + ElevenLabs и Vosk — чтобы пушка была»).
//
// «Астра!» → она отвечает «Да?» и слушает фразу (astraEars.js, Vosk на компьютере).
// Типичная фраза (привет, как дела, собери ресурсы/билд, открой ярмарку, шутка, спасибо, пока…) —
// ответ заготовкой, озвученной голосом Jessica заранее, и сразу дело. Нетипичная или Vosk не уверен —
// на сайт (POST /api/astra/launcher/v1/talk): там звук фразы точно распознаёт ElevenLabs, ответ
// придумывает нейросеть (чат Astra на сайте), Jessica озвучивает его вживую — ключи только на сервере.
// Сайт недоступен — старый чат GET /api/astra/player/{id}/ask, ответ текстом и междометием.
// После её ответа ещё 10 с можно говорить без имени — диалог; «пока», «всё», «хватит» — конец.
// Память разговора (01.12): то, на что она ответила сама заготовкой, копится здесь и уходит на сайт со
// следующим запросом (ctx) — там весь разговор за 30 минут и факты «запомни, что…» (ConversationMemory).
// Звук фразы уходит на сайт только при отдельном согласии astraVoiceConsent; без неё — только текст от Vosk.
// Живой разговор (01.12): на сайте отвечает Astra-персонаж (AstraAgent::talk) — своими словами, с эмоцией и
// делами из списка (ACTIONS, их же проверяет сайт). С вопросом уходит «что сейчас в замке» (scene): её день
// из дневника, время суток, погода, симпатия, готовые ресурсы. Команды («собери ресурсы») — заготовками
// сразу, без сайта; болтовня («как дела», «что делаешь») — персонажу, заготовка — если сайт недоступен.

import { Lang } from '../lang.js';
import { Settings } from '../settings.js';
import { App } from '../app.js';
import { Stats } from '../stats.js';
import { AstraEars } from './astraEars.js';
import { AstraMatch3 } from './astraMatch3.js';
import { AstraHelper } from './astraHelper.js';
import { AstraLife } from './astraLife.js';
import { AstraWorld } from './astraWorld.js';
import { AstraNews } from './astraNews.js';
import { AstraDiary } from './astraDiary.js';
import { AstraHouse } from './astraHouse.js';

const PHRASES = {
  ru: {
    v_howareyou: ['Отлично! С тобой всегда хорошо.', 'Всё хорошо, слежу за замком.', 'Прекрасно! Фермы работают, кот спит, ты здесь.', 'Чудесно. А у тебя как?'],
    v_bye: ['Пока! Зови, если что.', 'До встречи! Я буду рядом.', 'Пока-пока! Удачных боёв.'],
    v_whoami: ['Я Астра, твоя помощница в замке.', 'Я Астра! Слежу за замком, подсказываю и болею за тебя.'],
    v_notheard: ['Не расслышала, повтори?', 'Ой, прослушала. Скажи ещё раз?'],
    v_think: ['Хм, дай подумать…', 'Сейчас соображу…', 'Минутку, вспоминаю…'],
    v_open: ['Открываю!', 'Сейчас открою!'],
    // «три в ряд», прятки, домик (владелец 03.12: «поправим ответы на поиграть в три в ряд»)
    v_m3open: ['Открываю «три в ряд»! Играй, а если захочешь — скажи «сыграй за меня».', 'Давай! Открываю «Фарм талантов». Подсказать ход — скажи «подскажи».'],
    v_m3wait: ['Открываю «три в ряд» — сейчас сыграю!', 'Пойдём в «три в ряд», покажу класс!'],
    v_m3fail: ['Не получилось открыть «три в ряд». Открой его сам, и я сыграю.'],
    v_together: ['Давай! Во что? Могу открыть «три в ряд», станцевать или показать фокус.', 'С радостью! Выбирай: «три в ряд», танец или магия?'],
    v_together_house: ['Давай! Во что? «Три в ряд», прятки или потанцую?', 'Ура! Выбирай: «три в ряд», прятки у домика или танец?'],
    v_nohouse: ['У меня пока нет домика в замке — его можно купить на ярмарке и поставить.'],
    v_house: ['Заходи, покажу свою комнату!', 'Проходи ко мне в гости!'],
    v_build_open: ['Открой героя, и я соберу билд.'],
    v_quiet: ['Хорошо, помолчу.', 'Поняла, буду тихой.'],
    v_welcome: ['Всегда пожалуйста!', 'Обращайся!', 'Рада помочь!'],
    // разговор без нейросети (11.11): ответы на частые вопросы — заранее озвучены
    v_yes: ['Отлично!', 'Вот и славно!', 'Ага, договорились.', 'Ура!'],
    v_no: ['Ну ладно.', 'Хорошо, как скажешь.', 'Поняла, не буду.'],
    v_see_yes: ['Ура, ты меня видишь! А я тебя.', 'Вот и я! Машу тебе!', 'Хи-хи, значит, не потеряешь меня.'],
    v_see_no: ['Как не видишь? Я же вот здесь, машу!', 'Ну посмотри внимательнее, я тут!'],
    v_move: ['Ой, мешаю? Сейчас подвинусь.', 'Отойду в сторонку.', 'Так лучше? Я тут постою.'],
    v_move_back: ['Вернулась на своё место.'],
    v_praise_more: ['Ой, спасибо… Я стараюсь!', 'Ты меня балуешь!', 'Приятно-то как! Спасибо!', 'Ты тоже молодец, между прочим.'],
    v_hero_ask: ['Сейчас подберу тебе героя…', 'Дай посмотрю, на ком тебе лучше играть…'],
    v_unknown: ['Хм… На это я пока не знаю ответа. Спроси меня про бои, героев или билды — или попроси потанцевать!', 'Ой, тут я не мастер. Зато могу подобрать героя, собрать билд или показать фокус!', 'Не знаю, что сказать… Давай лучше я тебе станцую?'],
    // чувства игрока и приветствия — при связи отвечает живой персонаж, без связи — эти заготовки (без рода игрока)
    f_sad: ['Иди сюда, посиди со мной. Всё наладится, правда.', 'Мне жаль, что грустно. Я рядом, хочешь — просто помолчим вместе.', 'Грусть пройдёт. А я никуда не денусь.'],
    f_lost: ['Обидно, понимаю. Но одно поражение ничего не значит — следующий бой будет лучше.', 'Бывает. Даже лучшие проигрывают. Отдохни немного и попробуем снова.', 'Не расстраивайся. Я всё равно за тебя болею.'],
    f_won: ['Ура! Я знала, что у тебя получится!', 'Победа! Вот это да, горжусь тобой!', 'Ты молодец! Так держать!'],
    f_tired: ['Тогда отдохни. Замок подождёт, а я присмотрю за фермами.', 'Отдых — это тоже важно. Может, чаю и немного тишины?', 'Береги себя. Я тут всё посторожу.'],
    f_angry: ['Ох, понимаю, бывает обидно. Выдохни — следующий бой точно будет лучше.', 'Не злись, а то нервы дороже рейтинга. Давай я станцую, чтобы стало веселее?', 'Бывают такие команды… Проигрыш — не только твоя вина, не вини себя.'],
    f_gm: ['Доброе утро! Как спалось?', 'Утро доброе! Я уже проснулась и жду тебя.', 'Доброе утро! Сегодня будет хороший день.'],
    f_gn: ['Спокойной ночи! Сладких снов.', 'Добрых снов! Я присмотрю за замком.', 'Спокойной ночи. Приходи завтра, я буду ждать.'],
    v_offline: ['Связь с сайтом пропала, поэтому сейчас я понимаю только простые просьбы: собрать ресурсы, потанцевать, сменить погоду.', 'Ой, я сейчас без связи и не могу подумать как следует. Попроси что-нибудь простое — собрать ресурсы или станцевать!'],
    v_nomodel: ['Голосовое общение пока недоступно: на этом компьютере нет модели распознавания речи. Пиши мне в чат.'],
    q_age: ['Мне столько же, сколько этому замку. Ну, почти.', 'Возраст волшебниц не спрашивают! Хи-хи.'],
    q_live: ['Я живу здесь, в замке. А если построишь мне домик — буду жить в нём!', 'В твоём замке. Тут уютно.'],
    q_like: ['Люблю звёзды, котиков, тёплый чай и когда ты побеждаешь.', 'Мне нравится гулять по замку и болтать с тобой.'],
    q_color: ['Фиолетовый, конечно! Посмотри на меня.', 'Сиреневый. Как мои волосы.'],
    q_food: ['Пирожки с ягодами! И чай с мёдом.', 'Я ем звёздную пыль. Шучу — печенье.'],
    q_favhero: ['Мне нравятся все герои. Но больше всего — тот, на котором играешь ты.', 'Мой любимый герой — ты!'],
    q_real: ['Я настоящая волшебница. Ну, почти настоящая.', 'Я живу в твоём лаунчере. По-моему, это вполне настоящее.'],
    q_doing: ['Слежу за замком и жду тебя.', 'Думаю, чем бы заняться. Может, потанцевать?', 'Разговариваю с самым интересным человеком!'],
    q_tired: ['Немножко. Но с тобой я всегда бодрая!', 'Чуть-чуть. Можно я потом подремлю на солнышке?'],
    q_sleep: ['Я сплю, когда тебя нет. Или когда ты долго молчишь.', 'Иногда дремлю на травке. Тсс!'],
    q_bored: ['С тобой не скучно! Но если хочешь — давай поиграем.', 'Немножко. Пойдём погуляем?'],
    q_friend: ['Конечно, мы друзья! Самые лучшие.', 'Ты мой самый любимый игрок. Только никому не говори.'],
    q_name: ['Астра — значит «звезда». Красиво, правда?', 'Меня назвали в честь звёзд.'],
    q_dream: ['Мечтаю увидеть бой своими глазами. И чтобы у тебя были одни победы.', 'Мечтаю о большом домике с садом и звёздным окном.'],
    q_fear: ['Боюсь, что ты уйдёшь и не вернёшься.', 'Грозы немножко боюсь. И пауков!'],
    q_canyou: ['Я умею: собирать ресурсы, улучшать здания и склад, собирать билд любому герою — просто назови его, подсказывать по заданиям, открывать «три в ряд» и играть в него за тебя, играть в прятки у домика, рассказывать новости, менять погоду и время суток, танцевать и колдовать. Просто попроси!'],
    q_sing: ['Ля-ля-ля… Я стесняюсь! Давай лучше станцую.', 'Петь не умею, а вот танцевать — сколько угодно!'],
    q_together: ['Давай! Хочешь — потанцую, поколдую или сыграем в «три в ряд»?', 'Можно погулять по замку. Или я покажу фокус!'],
    q_weather: ['Посмотри в окно замка! Скажи — и я поменяю погоду.'],
    q_want: ['Хочу, чтобы у тебя были одни победы! А ещё — домик с большим окном и тёплый плед.', 'Хочу погулять с тобой по замку. И пирожок.', 'Мне бы новое платье… Осеннее, с беретом!'],
    q_buy: ['Бери то, на ком будешь играть чаще всего — так кристаллы не пропадут зря.', 'Я бы взяла образ любимого героя. Красота должна быть в бою!', 'Сначала то, что нравится тебе. А я потом похвалю!'],
    q_think: ['Думаю, у нас всё получится!', 'Мне кажется, ты отлично справляешься.'],
    v_do: ['С удовольствием!', 'Сейчас!', 'Смотри!', 'Ага, уже иду!'],
    v_cant: ['Сейчас не получится — дай мне минутку.', 'Чуть позже, ладно? Я пока занята.'],
  },
  en: {
    f_sad: ['Come here, sit with me. Everything will be fine, really.', "I'm sorry you're sad. I'm here — we can just be quiet together.", "Sadness will pass. And I'm not going anywhere."],
    f_lost: ['That hurts, I know. But one defeat means nothing — the next battle will be better.', 'It happens. Even the best lose. Rest a little and we will try again.', "Don't be upset. I'm still cheering for you."],
    f_won: ['Yay! I knew you could do it!', "Victory! Wow, I'm proud of you!", 'Well done! Keep it up!'],
    f_tired: ["Then rest. The castle can wait, and I'll look after the farms.", 'Rest matters too. Maybe some tea and a bit of quiet?', "Take care of yourself. I'll keep watch here."],
    f_angry: ['Oh, I understand, it can be frustrating. Breathe out — the next battle will be better.', "Don't be angry, your nerves are worth more than rating. Shall I dance to cheer you up?", "Some teams are like that… A loss isn't only your fault, don't blame yourself."],
    f_gm: ['Good morning! How did you sleep?', "Good morning! I'm already up and waiting for you.", 'Good morning! Today will be a good day.'],
    f_gn: ['Good night! Sweet dreams.', "Sleep well! I'll look after the castle.", "Good night. Come back tomorrow, I'll be waiting."],
    v_offline: ['I lost connection to the site, so right now I only understand simple requests: collect resources, dance, change the weather.', "Oops, I'm offline and can't think properly. Ask me something simple — collect resources or dance!"],
    v_nomodel: ["Voice chat isn't available yet: this computer has no speech recognition model. Type to me in the chat."],
    q_age: ['As old as this castle. Well, almost.', "You don't ask a sorceress her age! Hee-hee."],
    q_live: ["I live here, in the castle. And if you build me a house, I'll live in it!", "In your castle. It's cosy here."],
    q_like: ['I love stars, kittens, warm tea and when you win.', 'I like walking around the castle and chatting with you.'],
    q_color: ['Purple, of course! Look at me.', 'Lilac. Like my hair.'],
    q_food: ['Berry pies! And tea with honey.', 'I eat stardust. Just kidding — cookies.'],
    q_favhero: ['I like all heroes. But most of all — the one you play.', 'My favourite hero is you!'],
    q_real: ["I'm a real sorceress. Well, almost real.", 'I live in your launcher. Sounds real enough to me.'],
    q_doing: ['Watching the castle and waiting for you.', 'Thinking about what to do. Maybe dance?', 'Talking to the most interesting person!'],
    q_tired: ["A little. But with you I'm always full of energy!", 'A bit. Can I nap in the sun later?'],
    q_sleep: ["I sleep when you're away. Or when you're quiet for a long time.", 'Sometimes I doze on the grass. Shh!'],
    q_bored: ["Never with you! But if you like, let's play.", "A little. Shall we go for a walk?"],
    q_friend: ['Of course we are friends! The best ones.', "You're my favourite player. Just don't tell anyone."],
    q_name: ['Astra means "star". Pretty, right?', 'I was named after the stars.'],
    q_dream: ['I dream of seeing a battle with my own eyes. And of you winning every time.', 'I dream of a big house with a garden and a starry window.'],
    q_fear: ["I'm afraid you'll leave and never come back.", "I'm a little afraid of thunderstorms. And spiders!"],
    q_sing: ["La-la-la… I'm shy! Let me dance instead.", "I can't sing, but I can dance as much as you like!"],
    q_together: ["Let's! Shall I dance, cast a spell, or shall we play match-three?", 'We could walk around the castle. Or I can show you a trick!'],
    q_weather: ["Look out of the castle window! Say the word and I'll change the weather."],
    q_want: ['I want you to win every time! And a house with a big window and a warm blanket.', 'I want to walk around the castle with you. And a pie.', 'I could use a new dress… An autumn one, with a beret!'],
    q_buy: ["Get the one you'll play most — that way the crystals won't go to waste.", "I'd get a skin for your favourite hero. Beauty belongs in battle!", "First what you like. And I'll compliment it afterwards!"],
    q_think: ["I think we'll make it!", "I think you're doing great."],
    v_howareyou: ['Great! It is always nice with you.', 'All good, keeping an eye on the castle.'],
    v_bye: ['Bye! Call me if you need me.'],
    v_whoami: ['I am Astra, your castle helper.'],
    v_notheard: ['I did not catch that, say again?'],
    v_think: ['Hmm, let me think…'],
    v_open: ['Opening!'],
    v_m3open: ['Opening match-three! Say “play for me” if you want me to play.'],
    v_m3wait: ['Opening match-three — watch me play!'],
    v_m3fail: ['Could not open match-three. Open it yourself and I will play.'],
    v_together: ['Sure! Match-three, a dance or some magic?'],
    v_together_house: ['Sure! Match-three, hide-and-seek or a dance?'],
    v_nohouse: ['I do not have a house in the castle yet.'],
    v_house: ['Come in, I will show you my room!'],
    v_build_open: ['Open a hero and I will make the build.'],
    v_quiet: ['Okay, I will be quiet.'],
    v_welcome: ['You are welcome!'],
    v_yes: ['Great!', 'Deal!'],
    v_no: ['Okay then.', 'Alright, as you wish.'],
    v_see_yes: ['Yay, you can see me! I see you too.'],
    v_see_no: ['How can you not? I am right here, waving!'],
    v_move: ['Oh, in the way? Moving.', 'I will step aside.'],
    v_move_back: ['Back in my spot.'],
    v_praise_more: ['Oh, thank you… I am trying!', 'You spoil me!'],
    v_hero_ask: ['Let me pick a hero for you…'],
    v_unknown: ['Hmm… I do not know that one yet. Ask me about games, heroes or builds — or ask me to dance!'],
    q_canyou: ['I can collect resources, upgrade buildings and the storage, keep an eye on castle resources, pick a hero and a build, help with quests, play match-three, dance, do magic, walk around, change the time of day and the weather. Just ask!'],
    v_do: ['With pleasure!', 'Watch this!'],
    v_cant: ['Not right now — give me a minute.'],
  },
};

// Типичные фразы: первое совпавшее правило. Сравнение по основам слов — Vosk пишет строчными без знаков.
export const INTENTS = [
  // только короткий ответ целиком: «давай потанцуем» — это просьба, а не «да»
  { id: 'yes', re: /^((да|ага|угу|конечно|давай|хорошо|ладно|окей|ок|согласен|согласна|можно|го|поехали|вижу|тебя|ну|разумеется|естественно|конечно|отлично|прекрасно|видно)( |$)){1,4}$/ },
  { id: 'no', re: /^(нет|неа|не)(( (нет|не|надо|сейчас|хочу|потом|позже|вижу|спасибо|пока|нужно))){0,3}$/ },
  // «всё» — только целиком («всё», «всё спасибо»), иначе «все ресурсы собери» стало бы прощанием
  { id: 'f_gn', re: /спокойной ночи|сладких снов|добрых снов|пойду спать|я спать/ },
  { id: 'f_gm', re: /доброе утро|с добрым утром|утро доброе/ },
  { id: 'bye', re: /^(пока|до свидания|хватит|отбой)( |$)|^все( спасибо)?$|^спасибо все$|до встречи|спокойной ночи/ },
  // «сходи на ярмарку» — не игра: «сходи/походи» только с «за меня»
  // она играет сама: «сыграй (за меня / в три в ряд)»; «поиграй со мной» — это вместе (q_together)
  { id: 'm3play', re: /(сыграй|поиграй|играй|сходи|походи) (за меня|вместо меня|сама)|^(сыграй|поиграй)( в (три в ряд|мини игру|фарм талантов))?$/ },
  { id: 'hide', re: /прятк|спрячься|поиграем в прят/ },
  // игрок хочет сам: «давай поиграем / хочу поиграть / открой … три в ряд / мини-игру»
  { id: 'm3open', re: /три в ряд|мини игр|фарм талант|матч три/ },
  { id: 'house_open', re: /(пойд[её]м|пошли|зайд[её]м|можно|хочу|открой|покажи|загляну|заглянем|пусти|приглашай|в гости).{0,20}(к тебе|домик|твой дом|твою комнату|твоей комнат|комнат[уы] астр|гардероб)/ },
  { id: 'quests', re: /задани|квест/ },
  { id: 'insight', re: /как я играю|как у меня (дела )?в (игре|боях)|мои бои|совет по игре|что у меня (с|по) (игрой|боями)|каким героем/ },
  { id: 'story', re: /расскажи (историю|что нибудь|что-нибудь|сказку)|историю/ },
  { id: 'collect', re: /(собер|собира|забер).*(ресурс|урожай|ферм|склад)|(ресурс|урожай).*(собер|собира)/ },
  { id: 'build', re: /(собер|сдела|подбер).*(билд|сборк|таланты)|билд/ },
  { id: 'fair', re: /(открой|покажи|пойд[её]м|зайд[её]м).*(ярмарк|магазин)|ярмарк/ },
  { id: 'joke', re: /шутк|пошути|анекдот|рассмеши|смешное/ },
  { id: 'tip', re: /подскаж|совет|что (мне )?делать|что посоветуешь/ },
  { id: 'howareyou', re: /как (у тебя )?дела|как ты|как поживаешь|как настроение/ },
  { id: 'whoami', re: /кто ты|как тебя зовут|ты кто/ },
  { id: 'thanks', re: /спасибо|благодар/ },
  { id: 'praise', re: /молодец|умница|умничка|хорошая|красивая|красавица|милая|миленькая|классная|крутая|супер|лучшая|прелесть|чудо|обожаю|люблю тебя|нравишься|хорошо выглядишь|отлично|здорово|клево|круто|спасибо тебе большое|ты топ|ты огонь|няшка|лапочка|солнышко/ },
  { id: 'quiet', re: /замолчи|помолчи|тише|не мешай|не болтай/ },
  // голосом — время суток и погода (11.11)
  { id: 'w_auto', re: /(верни|сделай|поставь).*(как было|обычн)|по умолчанию/ },
  { id: 'w_night', re: /(сделай|смени|поставь|включи|давай|хочу|пусть будет).*(ноч)|^ночь$/ },
  { id: 'w_evening', re: /(сделай|смени|поставь|включи|давай|хочу|пусть будет).*(вечер|закат)|^вечер$/ },
  { id: 'w_morning', re: /(сделай|смени|поставь|включи|давай|хочу|пусть будет).*(утро|рассвет)|^утро$/ },
  { id: 'w_day', re: /(сделай|смени|поставь|включи|давай|хочу|пусть будет).*(день|днем|светло)|^день$/ },
  { id: 'w_sun', re: /(сделай|смени|включи|давай|хочу|пусть будет).*(солнц|ясн)|(убери|выключи|останови|прекрати).*(дожд|снег|погод)/ },
  { id: 'w_rain', re: /(сделай|смени|включи|давай|хочу|пусть|вызови).*(дожд|ливень)/ },
  { id: 'w_snow', re: /(сделай|смени|включи|давай|хочу|пусть|вызови).*(снег)/ },
  { id: 'q_weather', re: /какая (сейчас )?погода/ },
  // ответы на её вопросы и кнопки — «да/нет» (см. AstraTalk.local: если висит предложение — жмёт кнопку)
  { id: 'move', re: /подвинься|отодвинься|сдвинься|отойди|уйди в сторону|не загораживай|ты мешаешь|мешаешь|переместись|в другой угол|на другую сторону/ },
  { id: 'move_back', re: /вернись на место|встань на место|обратно на место/ },
  { id: 'hero', re: /(выбери|подбери|посоветуй|помоги выбрать|подскажи).*(героя|персонажа)|на ком (мне )?(поиграть|сыграть|играть|катать)|за кого (мне )?(играть|поиграть|сыграть)|какого героя|кем (мне )?(играть|поиграть|сыграть)/ },
  { id: 'q_canyou', re: /что ты умеешь|что ты можешь|твои умения|чем ты можешь помочь/ },
  { id: 'q_age', re: /сколько тебе лет|твой возраст/ },
  { id: 'q_live', re: /где ты живешь|где твой дом/ },
  { id: 'q_like', re: /что ты любишь|что тебе нравится|твои увлечения/ },
  { id: 'q_color', re: /любимый цвет/ },
  { id: 'q_food', re: /любимая еда|что ты ешь|ты ешь|что ты любишь есть/ },
  { id: 'q_favhero', re: /любимый герой|какой герой тебе нравится/ },
  { id: 'q_real', re: /ты настоящая|ты живая|ты робот|ты нейросеть|ты бот|ты программа|ты человек/ },
  { id: 'q_doing', re: /что (ты )?делаешь|чем (ты )?занимаешься|чем занята/ },
  { id: 'q_tired', re: /ты устала|не устала/ },
  { id: 'q_sleep', re: /ты спишь|когда ты спишь|ты не спишь/ },
  { id: 'q_bored', re: /тебе скучно|ты скучаешь|скучала/ },
  { id: 'q_friend', re: /мы друзья|ты мой друг|будем друзьями|ты меня любишь|я тебе нравлюсь/ },
  { id: 'q_name', re: /почему (тебя зовут )?астра|что значит (твое )?имя/ },
  { id: 'q_dream', re: /о ч[её]м (ты )?мечтаешь|твоя мечта/ },
  { id: 'q_fear', re: /чего (ты )?боишься/ },
  { id: 'q_sing', re: /спой|песню|пропой/ },
  // новости игры (astraNews.js)
  { id: 'news_open', re: /(открой|покажи|включи).*(новост)/ },
  { id: 'news', re: /что нового|какие новости|есть (ли )?(новости|новое)|новост|что случилось в игре/ },
  // склад
  // «улучши ферму / склад / что-нибудь» — дело; «что со складом» — рассказ о складе (ниже)
  // тратит ресурсы — только явная просьба про здание: «как улучшить игру» сюда не попадает
  { id: 'upgrade', re: /(улучши|прокачай|апгрейдни|расширь|подними уровень).{0,30}(здани|ферм|склад|постройк|шахт|копи|лесопил|что.?нибудь|замок|замке)/ },
  { id: 'storage', re: /склад/ },
  { id: 'q_want', re: /что ты хочешь|чего (ты )?хочешь|что тебе (подарить|купить)|твое желание/ },
  { id: 'q_buy', re: /что (мне )?(купить|взять в магазине|выбрать на ярмарке)|стоит (ли )?покупать|что посоветуешь купить/ },
  { id: 'q_think', re: /что (ты )?думаешь|как считаешь|твое мнение/ },
  { id: 'q_together', re: /чем займ[её]мся|что будем делать|мне скучно|давай поиграем|во что поиграем|поиграй со мной|поиграем со мной|давай играть|хочу поиграть( с тобой)?$|^поиграем$/ },
  // просьбы подвигаться (11.11): «потанцуй», «погуляй», «поколдуй»…
  { id: 'act_tour', re: /обход|проверь замок|осмотри замок|пройдись по замку/ },
  { id: 'act_dance', re: /танц|потанцуй|станцуй|спляши/ },
  { id: 'act_magic', re: /колдуй|поколдуй|заклинан|магию|магия|наколдуй|фокус/ },
  { id: 'act_stroll', re: /погуляй|прогуляйся|пройдись|гулять|прогулк/ },
  { id: 'act_butterfly', re: /бабочк/ },
  { id: 'act_exercise', re: /зарядк|разомнись|попрыгай|прыгни|прыгай/ },
  { id: 'act_stars', re: /звезд|звёзд/ },
  { id: 'act_nap', re: /поспи|вздремни|отдохни|приляг/ },
  { id: 'act_far_wave', re: /помаши|махни/ },
  { id: 'hello', re: /^(привет|здравствуй|здравствуйте|хай|добрый (день|вечер)|доброе утро)/ },
  // чувства игрока — последними: команда в той же фразе важнее
  { id: 'f_lost', re: /(я )?(проиграл|проиграла|слил|слила|продул|продула)|поражени/ },
  { id: 'f_won', re: /(я )?(выиграл|выиграла|победил|победила|затащил|затащила)|^победа|мы победили/ },
  { id: 'f_tired', re: /(я )?(устал|устала|вымотал|вымоталась|сил нет|спать хочу)/ },
  { id: 'f_angry', re: /бесит|злюсь|достал|достали|тупые|раки|ненавижу/ },
  { id: 'f_sad', re: /грустно|печально|плохо мне|мне плохо|обидно|расстро|тоскливо|одиноко/ },
];
// Слова-паразиты и обращения — мимо (Vosk пишет их как есть: «ну астра слушай потанцуй пожалуйста»)
const FILLER = new Set(['ну', 'слушай', 'послушай', 'пожалуйста', 'пж', 'плиз', 'эй', 'ой', 'ка', 'астра', 'астро', 'астру', 'астрочка', 'э', 'эм', 'ммм', 'вот', 'короче', 'типа', 'же', 'ли', 'бы']);
export function clean(text) {
  return String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z\s]/g, ' ').split(/\s+/).filter((w) => w && !FILLER.has(w)).join(' ');
}
// Примеры фраз — для нечёткого сравнения, когда распознавание ошиблось в буквах («патанцуй», «скалько тебе лет»)
const EXAMPLES = {
  act_dance: ['потанцуй', 'станцуй', 'танцуй'], act_magic: ['покажи магию', 'поколдуй', 'покажи фокус'], act_stroll: ['погуляй', 'прогуляйся'],
  act_butterfly: ['лови бабочку', 'поймай бабочку'], act_exercise: ['сделай зарядку', 'попрыгай'], act_stars: ['покажи звезды'], act_nap: ['отдохни', 'поспи'],
  act_far_wave: ['помаши', 'помаши мне'], act_tour: ['сделай обход', 'проверь замок'], collect: ['собери ресурсы', 'собери урожай'], build: ['собери билд'],
  fair: ['открой ярмарку'], joke: ['расскажи шутку', 'пошути'], story: ['расскажи историю', 'расскажи сказку'], howareyou: ['как дела', 'как ты'],
  whoami: ['кто ты', 'как тебя зовут'], thanks: ['спасибо'], praise: ['молодец', 'умница', 'ты классная', 'ты красивая'], hello: ['привет', 'здравствуй'],
  bye: ['пока', 'до свидания', 'спокойной ночи'], quests: ['какие задания', 'что по заданиям'], hero: ['выбери героя', 'на ком поиграть', 'какого героя взять'],
  w_day: ['сделай день'], w_night: ['сделай ночь'], w_evening: ['сделай вечер'], w_morning: ['сделай утро'], w_rain: ['включи дождь'], w_snow: ['включи снег'],
  w_sun: ['сделай солнце', 'убери дождь'], w_auto: ['верни как было'], move: ['подвинься', 'отойди'], move_back: ['вернись на место'],
  news: ['что нового', 'какие новости'], news_open: ['открой новости'], storage: ['что со складом', 'улучши склад'],
  q_canyou: ['что ты умеешь'], q_age: ['сколько тебе лет'], q_want: ['что ты хочешь'], q_together: ['чем займемся', 'мне скучно'], q_like: ['что ты любишь'],
  m3play: ['сыграй за меня'], insight: ['как я играю'], tip: ['дай совет', 'подскажи'], quiet: ['помолчи', 'тише'],
};
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// похожесть 0..1 (без пробелов: Vosk рвёт и склеивает слова — «по танцуй», «какдела»)
export function similar(a, b) {
  a = a.replace(/\s+/g, '');
  b = b.replace(/\s+/g, '');
  return 1 - lev(a, b) / Math.max(a.length, b.length, 1);
}
export function fuzzyIntent(t) {
  if (!t || t.length > 40) return null; // длинная фраза — это вопрос, не команда
  let best = null, score = 0;
  for (const [id, list] of Object.entries(EXAMPLES)) {
    for (const ex of list) {
      const k = similar(t, ex);
      if (k > score) { score = k; best = id; }
    }
  }
  return score >= 0.72 ? best : null;
}
// «запомни…», «забудь…», «что ты обо мне помнишь» — память на сайте, а не своя команда
// («запомни, что я люблю собирать ресурсы» — не «собери ресурсы»)
const MEMORY_RE = /^(астра )?(пожалуйста )?(запомни|забудь)|что ты (обо мне|про меня|о мне) (помнишь|знаешь|запомнил)|что ты (помнишь|знаешь|запомнила?) (обо мне|про меня)/;
export function isMemoryRequest(text) {
  return MEMORY_RE.test(String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z\s]/g, ' ').replace(/\s+/g, ' ').trim());
}
// частые ошибки малой модели Vosk: рвёт слова («по играем»), путает «три в ряд» («три ряд», «тривряд»)
const B = '(?<![а-яa-z])'; // граница слова: \b в JS не видит кириллицу
const E = '(?![а-яa-z])';
const FIXES = [
  [new RegExp(`${B}по (играть|играем|играй|играю|играешь|танцуй|танцуем|танцевать|гуляй|гуляем|колдуй|колдуем|спи|махай|моги|молчи|кажи)${E}`, 'g'), 'по$1'],
  [new RegExp(`${B}с (играй|играем|играть|танцуй)${E}`, 'g'), 'с$1'],
  [new RegExp(`${B}(тр[еи]х? ?в? ?р[яа]д[уа]?|тривряд|три вряд|три в рад)${E}`, 'g'), 'три в ряд'],
  [new RegExp(`${B}мини ?игр`, 'g'), 'мини игр'],
  [new RegExp(`${B}(пр[яи]дки|прядке|прятке|пр[яи]тки)${E}`, 'g'), 'прятки'],
  [new RegExp(`${B}у лучши${E}`, 'g'), 'улучши'],
];
export function normalize(text) {
  let t = String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [re, to] of FIXES) t = t.replace(re, to);
  return t.replace(/\s+/g, ' ').trim();
}
export function intentOf(text) {
  const raw = normalize(text);
  if (!raw || MEMORY_RE.test(raw)) return null;
  const t = clean(raw);
  return INTENTS.find((x) => x.re.test(raw))?.id || (t && INTENTS.find((x) => x.re.test(t))?.id) || fuzzyIntent(t) || null;
}

const CONF_OK = 0.82; // ниже — Vosk не уверен: переспросить у сайта (точное распознавание ElevenLabs)
// Vosk уверен во всей фразе — звук на сайт не нужен: точное распознавание стоит около секунды ожидания
const CONF_SURE = 0.9;
// просьба сделать дело (игра, прятки, улучшить…) узнана — делает сразу, не отдавая нейросети
// (владелец 03.12: «должна это делать, а не просто думать»)
const CONF_ACT = 0.6;
// дела, которые сайт может попросить сделать после ответа (как VoiceReply::ACTIONS на сайте)
export const ACTIONS = new Set(['collect', 'fair', 'build', 'news_open', 'm3play', 'act_dance', 'act_magic', 'act_stroll', 'act_tour',
  'act_butterfly', 'act_exercise', 'act_stars', 'act_nap', 'act_far_wave', 'move', 'move_back', 'w_rain', 'w_snow', 'w_sun', 'w_auto',
  'w_morning', 'w_day', 'w_evening', 'w_night', 'quiet', 'upgrade', 'm3open', 'hide', 'house_open']);
// болтовня — живым ответом персонажа (заготовка — запасной путь); команды — заготовками сразу
export function chatty(intent) {
  return intent === 'howareyou' || intent === 'whoami' || /^f_/.test(intent || '') || (/^q_/.test(intent || '') && intent !== 'q_together');
}
const FEEL = { f_sad: 'sad', f_lost: 'sad', f_won: 'proud', f_tired: 'worried', f_angry: 'worried', f_gm: 'happy', f_gn: 'sleepy' };
const OFFLINE_MS = 60000; // после сбоя сети столько не ждать сайт — сразу заготовкой
const ASK_TIMEOUT = 10000;
const EMOTIONS = ['happy', 'sad', 'surprised', 'thinking', 'proud', 'love', 'worried', 'shy', 'wink', 'sleepy', 'neutral'];
// сама заводит разговор (01.12): после боя, при возвращении, утром и вечером — живой фразой персонажа,
// заготовка — если сайт не ответил. Не чаще раза в 15 минут и 8 раз в день; «помолчи» — не заводит.
const INIT_GAP = 15 * 60 * 1000;
const INIT_DAILY = 8;
const INIT_WAIT = 7000; // дольше — сказать заготовку, живой ответ уже не ждать
const TURN_MAX = 8; // своих реплик в памяти до следующего запроса на сайт
const TURN_TTL = 30 * 60 * 1000; // как разговор на сайте (ConversationMemory::SESSION)
const RECORD_MS = 8000; // что она сказала в ответ — пишется столько после фразы игрока, не больше двух реплик

export class AstraTalk {
  static A = null;
  static busy = false;
  static turns = []; // {role: player|astra, text, at} — разговор заготовками, ещё не отправленный на сайт
  static offlineUntil = 0; // сайт не отвечал — до этого времени отвечать заготовками, не ждать
  static offline() { return !AstraEars.online() || Date.now() < AstraTalk.offlineUntil; }
  static recordUntil = 0;
  static recorded = 0;

  // ---------- память разговора ----------
  static note(role, text) {
    if (!AstraEars.online()) return;
    const t = String(text || '').trim().slice(0, 200);
    if (!t) return;
    const now = Date.now();
    AstraTalk.turns = AstraTalk.turns.filter((x) => now - x.at < TURN_TTL).concat({ role, text: t, at: now }).slice(-TURN_MAX);
  }
  // её реплика в ответ на фразу игрока (не «Хм, дай подумать…» и не повтор из очереди)
  static said(text) {
    if (!text || Date.now() > AstraTalk.recordUntil || AstraTalk.recorded >= 2) return;
    const skip = [...(AstraTalk.t('v_think') || []), ...(AstraTalk.t('v_notheard') || [])];
    if (skip.includes(text)) return;
    const last = AstraTalk.turns[AstraTalk.turns.length - 1];
    if (last?.role === 'astra' && last.text === text) return;
    AstraTalk.recorded++;
    AstraTalk.note('astra', text);
  }
  static localTurn(intent, text, notePlayer = true) {
    if (notePlayer) AstraTalk.note('player', text); // фразу, которую уже видел сайт, второй раз не пишем
    AstraTalk.recordUntil = Date.now() + RECORD_MS;
    AstraTalk.recorded = 0;
    AstraTalk.local(intent);
  }
  // для сайта: [{role, text, ago (с)}]
  static ctx() {
    const now = Date.now();
    return AstraTalk.turns.filter((x) => now - x.at < TURN_TTL).map((x) => ({ role: x.role, text: x.text, ago: Math.round((now - x.at) / 1000) }));
  }
  static activeRequests = new Set();
  static generation = 0;
  static revoke() {
    ++AstraTalk.generation;
    for (const ctrl of AstraTalk.activeRequests) ctrl.abort();
    AstraTalk.activeRequests.clear();
    AstraTalk.turns = [];
    AstraTalk.recordUntil = 0;
    AstraTalk.busy = false;
  }
  static cloud() {
    return AstraEars.allowUpload();
  }
  // что сейчас в замке — для живого ответа (сайт пропускает только эти поля, VoiceScene)
  static scene() {
    const A = AstraTalk.A;
    const s = {};
    try { const t = AstraDiary.today?.(); if (Array.isArray(t) && t.length) s.today = t.slice(0, 15); } catch {}
    try { const p = AstraWorld.phase?.(); if (p) s.time = p; } catch {}
    try { const w = AstraWorld.now?.(); if (w) s.weather = w; } catch {}
    const aff = Number(A?.data?.affinity);
    if (Number.isFinite(aff)) s.affinity = Math.round(aff);
    try { const r = A?.ready?.(); if (Array.isArray(r)) s.ready = r.length; } catch {}
    try { const c = AstraLife.castleScene?.(); if (c) s.castle = c; } catch {}
    // есть ли её домик в замке (владелец 03.12: «домик же есть» — без этого она отвечала, что не видит его)
    try { s.house = Boolean(AstraHouse.building()); } catch {}
    return s;
  }
  // ---------- сама заводит разговор ----------
  static canInitiate(now = Date.now()) {
    const A = AstraTalk.A;
    if (!A?.root || Settings.settings?.astra === false || AstraTalk.busy || A.speaking?.() || AstraTalk.offline()) return false;
    if (typeof A.chatter === 'function' && A.chatter() === 0) return false;
    const d = A.data || {};
    const day = new Date(now).toISOString().slice(0, 10);
    const count = d.initDay === day ? Number(d.initCount) || 0 : 0;
    return count < INIT_DAILY && now - (Number(d.initAt) || 0) >= INIT_GAP;
  }
  // event: battle | return | morning | evening; extra — в scene (battle, away); fallback — заготовка
  static async initiate(event, extra, fallback) {
    const A = AstraTalk.A;
    if (!AstraTalk.canInitiate()) { fallback?.(); return false; }
    const d = A.data || (A.data = {});
    const day = new Date().toISOString().slice(0, 10);
    d.initCount = (d.initDay === day ? Number(d.initCount) || 0 : 0) + 1;
    d.initDay = day;
    d.initAt = Date.now();
    try { A.save?.(); } catch {}
    let r = null;
    try {
      r = await Promise.race([AstraTalk.ask('', null, { event, scene: extra || {} }), new Promise((res) => setTimeout(() => res(null), INIT_WAIT))]);
    } catch (e) { console.warn('astra initiative', e); }
    // нет живой фразы или игрок уже сам заговорил — заготовка (или ничего)
    if (!r?.text || r.intent !== 'llm' || AstraTalk.busy) { if (!AstraTalk.busy) fallback?.(); return false; }
    const emotion = EMOTIONS.includes(r.emotion) ? r.emotion : 'happy';
    if (r.audio) A.sayVoiced(r.text, emotion, r.audio);
    else A.say(r.text, emotion, [], Math.min(15000, 4000 + r.text.length * 60), false, false, true);
    AstraTalk.follow(); // можно ответить ей без имени
    return true;
  }

  // дело по просьбе (из ответа сайта) — после того, как она договорит
  static act(id) {
    const A = AstraTalk.A;
    if (!A?.root || !ACTIONS.has(id)) return;
    if (A.speaking() || AstraTalk.busy) { A.later(() => AstraTalk.act(id), 400); return; }
    try {
      if (id === 'upgrade') AstraLife.upgradeAsked(A.lastHeard);
      else if (id === 'collect') { if (A.ready().length) { A.data.lastAuto = Date.now(); A.collectAll(false, true); } }
      else if (id === 'fair') import('../window.js').then(({ Window }) => Window.show('main', 'shop')).catch(() => {});
      else if (id === 'build') A.buildTips?.buildFor?.(A, A.lastHeard);
      else if (id === 'news_open') AstraNews.open();
      else if (id === 'm3play') AstraTalk.m3(true, false);
      else if (id === 'm3open') AstraTalk.m3(false, false);
      else if (id === 'hide' || id === 'house_open') AstraTalk.house(id, false);
      else if (id === 'move') A.moveAside?.();
      else if (id === 'move_back') A.moveAside?.(true);
      else if (id === 'quiet') import('../settings.js').then(({ Settings: S }) => { S.settings.astraChatter = 0; S.WriteSettings(); }).catch(() => {});
      else if (id.startsWith('act_')) AstraLife.doAct(id.slice(4));
      else if (id.startsWith('w_')) AstraTalk.world(id);
    } catch (e) { console.error('astra act', id, e); }
  }
  // «три в ряд»: play — она играет сама (сначала откроет поле), иначе — открыть игроку
  static async m3(play, say) {
    const A = AstraTalk.A;
    const P = (g) => AstraTalk.phrase(g);
    const after = (ms = 400) => A.later(() => AstraTalk.follow(), ms);
    if (AstraMatch3.active()) {
      if (play) { if (!(await AstraMatch3.play())) after(); return; }
      if (say) A.say(P('v_m3open'), 'happy', [], 0, true);
      after();
      return;
    }
    if (say) A.say(P(play ? 'v_m3wait' : 'v_m3open'), 'happy', [], 0, true);
    try { const { Window } = await import('../window.js'); Window.show('main', 'farm'); } catch {}
    // поле появляется не сразу (окно, загрузка) — подождать до 8 с
    for (let i = 0; i < 40 && !AstraMatch3.active(); i++) await A.wait(200);
    if (!AstraMatch3.active()) { A.say(P('v_m3fail'), 'shy', [], 0, true); after(); return; }
    if (play) { await A.wait(800); await AstraMatch3.play(); }
    after();
  }
  // домик: прятки или в гости (комната и гардероб); домика нет — сказать
  static async house(id, say) {
    const A = AstraTalk.A;
    const P = (g) => AstraTalk.phrase(g);
    const after = (ms = 400) => A.later(() => AstraTalk.follow(), ms);
    if (!AstraHouse.building()) { A.say(P('v_nohouse'), 'shy', [], 0, true); after(); return; }
    // прятки — она идёт в домик пешком (нужна ходьба по замку); в гости — просто окно комнаты
    if (id === 'hide') { if (AstraHouse.placed()) AstraHouse.hide(); else AstraTalk.house('house_open', say); return; }
    if (say) A.say(P('v_house'), 'happy', [], 2000, true);
    const { AstraHouseRoom } = await import('./astraHouseRoom.js');
    A.later(() => AstraHouseRoom.open(A), say ? 1200 : 0);
  }
  static world(intent) {
    if (intent === 'w_auto') AstraWorld.auto();
    else if (['w_day', 'w_night', 'w_evening', 'w_morning'].includes(intent)) AstraWorld.setTime(intent.slice(2));
    else AstraWorld.setWeather(intent.slice(2));
  }

  // владелец 01.12: пока Astra говорит только по-русски (английские заготовки — позже)
  static t(key) {
    return PHRASES.ru[key];
  }
  static phrase(group) {
    const A = AstraTalk.A;
    const list = AstraTalk.t(group) || [];
    const s = (A?.freshest ? A.freshest(list) : list[0]) || '';
    A?.remember?.(s);
    return s;
  }

  static attach(A) {
    AstraTalk.A = A;
    // всё, что она говорит, проходит здесь: ответы на голосовую фразу запоминаются (said)
    if (!A.say?.astraTalk) {
      const say = A.say;
      A.say = function (text, ...rest) { AstraTalk.said(text); return say.call(this, text, ...rest); };
      A.say.astraTalk = true;
    }
    AstraEars.speaking = () => A.speaking() || AstraTalk.busy;
    AstraEars.onWake = () => AstraTalk.wake();
    AstraEars.onPhrase = (p) => AstraTalk.heard(p);
    AstraEars.mayListen = () => !document.hidden && !AstraEars.battle && !!A.root?.isConnected && !A.root.hidden && Date.now() >= (Number(A.data?.hiddenUntil) || 0);
    AstraEars.onRevoke = () => {
      AstraTalk.revoke();
      A.root?.classList.remove('is-listening');
      A.root?.querySelector?.('.astra-c__heard')?.remove?.();
      A.lastHeard = '';
    };
    AstraEars.onState = (s) => {
      A.root?.setAttribute('data-ears', s);
      if (s === 'nomodel' && !AstraTalk.toldNoModel) { AstraTalk.toldNoModel = true; A.say?.(AstraTalk.phrase('v_nomodel'), 'shy', [], 0, true); }
      if (s === 'nomic' || s === 'error') A.say(Lang.text(s === 'nomic' ? 'astraNoMic' : 'astraModelError'), 'shy', [], 0, true);
    };
    AstraEars.apply();
  }

  // Позвали. Обычно говорят на одном дыхании: «Астра, собери ресурсы» — поэтому сначала молча
  // слушает дальше; «Да?» — только если после имени тишина, и тогда ждёт фразу уже после своего ответа
  // (пока она говорит, уши не слушают — свой голос из колонок).
  static wake() {
    const A = AstraTalk.A;
    if (!A?.root) return;
    if (A.asleep) A.onInput();
    A.attend?.(); // посреди прогулки или сценки — остановилась и повернулась к тебе
    A.hideBubble(true);
    A.setEmotion('surprised', 1200);
    A.root.classList.add('is-listening');
    // молча слушает (ушко светится): её «Да-да?» глушило микрофон, и начало фразы пропадало
    // (владелец 03.12: «после слова Астра она не должна перебивать меня»)
  }

  // Фраза после имени (или продолжение диалога).
  static async heard({ text, conf, audio, timeout }) {
    const A = AstraTalk.A;
    if (!A?.root) return;
    A.root.classList.remove('is-listening');
    if (timeout) return; // промолчал — разговор закончен, снова ждёт имя
    if (!AstraTalk.cloud()) audio = null; // звук — только с согласия (настройка astraVoiceConsent)
    const intent = intentOf(text);
    A.lastHeard = text;
    AstraTalk.showHeard(text);
    // нет связи с сайтом — не ждать его: знакомое — заготовкой, непонятное — честно сказать
    if (AstraTalk.offline()) {
      if (intent) AstraTalk.localTurn(intent, text);
      else { AstraTalk.note('player', text); A.say(AstraEars.online() ? AstraTalk.phrase('v_offline') : Lang.text('astraLocalMode'), 'shy', [], 0, true); AstraTalk.follow(); }
      return;
    }
    // болтовня — живым ответом (заготовка, если сайт не ответил); команды — заготовкой сразу
    if (intent && ACTIONS.has(intent) && (conf >= CONF_ACT || !audio)) { AstraTalk.localTurn(intent, text); return; }
    if (chatty(intent) && (conf >= CONF_OK || !audio)) { await AstraTalk.remote(text, null, intent); return; }
    if (intent && conf >= CONF_OK) { AstraTalk.localTurn(intent, text); return; }
    if (intent && !audio) { AstraTalk.localTurn(intent, text); return; }
    await AstraTalk.remote(text, conf >= CONF_SURE ? null : audio, intent);
  }

  // ответить заготовкой и сделать дело; потом — ещё послушать (диалог)
  static local(intent) {
    const A = AstraTalk.A;
    const P = (g) => AstraTalk.phrase(g);
    const after = (ms = 400) => A.later(() => AstraTalk.follow(), ms);
    // в мини-игре: «подскажи» — ход, «хватит» — отдать поле
    if (AstraMatch3.active()) {
      if (intent === 'tip') { AstraMatch3.hint(); after(); return; }
      if (intent === 'bye' && AstraMatch3.playing()) { AstraMatch3.stop(); after(); return; }
    }
    // висит предложение с кнопками — «да» жмёт главную, «нет» — другую
    const btns = [...(A.parts.acts?.querySelectorAll('button') || [])];
    if ((intent === 'yes' || intent === 'no') && btns.length && !A.parts.bubble.hidden) {
      const b = intent === 'yes' ? btns.find((x) => x.classList.contains('is-primary')) || btns[0] : btns.find((x) => !x.classList.contains('is-primary')) || btns[btns.length - 1];
      b.click();
      after();
      return;
    }
    if (intent.startsWith('w_')) {
      AstraTalk.world(intent);
      after();
      return;
    }
    if (FEEL[intent]) { A.say(P(intent), FEEL[intent], [], 0, true); if (intent === 'f_gn') { A.gesture('wave', 2200); return; } after(); return; }
    if (intent.startsWith('q_') && intent !== 'q_together') { A.say(P(intent), intent === 'q_fear' ? 'shy' : intent === 'q_friend' ? 'love' : 'happy', [], 0, true); after(); return; }
    switch (intent) {
      case 'yes': {
        const see = A.asked?.ctx === 'see' && Date.now() - A.asked.at < 60000;
        A.say(P(see ? 'v_see_yes' : 'v_yes'), 'happy', [], 0, true);
        if (see) A.gesture('wave', 2000);
        A.asked = null;
        break;
      }
      case 'no': {
        const see = A.asked?.ctx === 'see' && Date.now() - A.asked.at < 60000;
        A.say(P(see ? 'v_see_no' : 'v_no'), see ? 'sad' : 'neutral', [], 0, true);
        A.asked = null;
        break;
      }
      case 'news': AstraNews.ask(); after(); return;
      case 'news_open': AstraNews.open(); after(); return;
      case 'upgrade': AstraLife.upgradeAsked(A.lastHeard); after(); return;
      case 'storage': A.storageAsk?.(); after(); return;
      case 'move': A.say(P('v_move'), 'shy', [], 0, true); A.moveAside?.(); break;
      case 'move_back': A.say(P('v_move_back'), 'happy', [], 0, true); A.moveAside?.(true); break;
      case 'hero': {
        A.say(P('v_hero_ask'), 'thinking', [], 1500, true);
        AstraTalk.remote('Какого героя мне выбрать?', null, 'hero', true);
        return;
      }
      case 'q_together': {
        // «давай поиграем» — спросить, во что (раньше сама выбирала случайное занятие — игрок хотел другого)
        Promise.resolve().then(() => {
          const house = AstraHouse.placed();
          const pick = (fn) => () => { fn(); };
          A.say(P(house ? 'v_together_house' : 'v_together'), 'happy', [
            { label: '«Три в ряд»', primary: true, run: pick(() => AstraTalk.m3(false, true)) },
            house ? { label: 'Прятки', run: pick(() => AstraTalk.house('hide', true)) } : { label: 'Магия', run: pick(() => AstraLife.doAct('magic')) },
            { label: 'Танец', run: pick(() => AstraLife.doAct('dance')) },
          ], 15000, true);
          after(15500);
        }).catch(() => after());
        return;
      }
      case 'quests': AstraHelper.questTip(true).then(() => after()).catch(() => after()); return;
      case 'insight': {
        AstraHelper.insightTip(true).then((ok) => { if (!ok) AstraTalk.remote(A.lastHeard || 'как я играю', null, null); else after(); }).catch(() => after());
        return;
      }
      case 'story': A.say(A.story(), 'happy', [], 0, true); break;
      case 'm3play': AstraTalk.m3(true, true); return;
      case 'm3open': AstraTalk.m3(false, true); return;
      case 'hide': case 'house_open': AstraTalk.house(intent, true); return;
      case 'bye': A.say(P('v_bye'), 'happy', [], 0, true); A.gesture('wave', 2200); return; // без продолжения
      case 'hello': A.gesture('wave', 2200); A.say(A.phrase('hello_day'), 'happy', [], 0, true); break;
      case 'howareyou': A.say(P('v_howareyou'), 'happy', [], 0, true); break;
      case 'whoami': A.say(P('v_whoami'), 'happy', [], 0, true); break;
      case 'thanks': A.say(P('v_welcome'), 'love', [], 0, true); break;
      case 'praise': A.praise(); if (Math.random() < 0.5) A.later(() => A.say(P('v_praise_more'), 'love', [], 0, true), 2600); break;
      case 'joke': A.say(A.phrase('joke'), 'wink', [], 0, true); break;
      case 'quiet': {
        A.say(P('v_quiet'), 'shy', [], 0, true);
        import('../settings.js').then(({ Settings }) => { Settings.settings.astraChatter = 0; Settings.WriteSettings(); }).catch(() => {});
        return;
      }
      case 'tip': {
        const tips = A.t('tips') || [];
        const tip = A.freshest(tips.map((x) => x[0]));
        A.remember(tip);
        A.say(tip, 'thinking', [], 0, true);
        break;
      }
      case 'collect': {
        if (!A.ready().length) { A.say(A.phrase('collect_none'), 'neutral', [], 0, true); break; }
        A.data.lastAuto = Date.now();
        A.collectAll(false, true);
        break;
      }
      case 'build': {
        // героя назвали — откроет его окно и соберёт сама; не назвали — открытому герою или спросит, какому
        A.buildTips?.buildFor?.(A, A.lastHeard).finally(() => after(1500));
        return;
      }
      case 'fair': {
        A.say(P('v_open'), 'happy', [], 0, true);
        import('../window.js').then(({ Window }) => Window.show('main', 'shop')).catch(() => {});
        break;
      }
      default: {
        if (intent.startsWith('act_')) {
          A.say(P('v_do'), 'happy', [], 1500, true);
          A.later(() => AstraLife.doAct(intent.slice(4)).then((went) => { if (!went) A.say(P('v_cant'), 'shy', [], 0, true); }), 1300);
          return;
        }
        break;
      }
    }
    after();
  }

  // Ждём, пока договорит, — и ещё послушать без имени.
  // что она расслышала — маленькой подписью у облачка (видно, как работает распознавание)
  static showHeard(text, exact = false) {
    const A = AstraTalk.A;
    if (!A?.root || !text) return;
    let el = A.root.querySelector('.astra-c__heard');
    if (!el) { el = document.createElement('div'); el.className = 'astra-c__heard'; A.root.append(el); }
    el.textContent = (exact ? '🎧 ' : '🎤 ') + '«' + String(text).slice(0, 80) + '»';
    el.hidden = false;
    clearTimeout(AstraTalk.heardTimer);
    AstraTalk.heardTimer = setTimeout(() => { el.hidden = true; }, 5000);
  }
  static follow() {
    const A = AstraTalk.A;
    if (!A?.root) return;
    if (A.speaking() || AstraTalk.busy) { A.later(() => AstraTalk.follow(), 400); return; }
    AstraEars.followUp();
  }

  // Нетипичная фраза: сайт (точное распознавание + нейросеть + живой голос).
  static async remote(text, audio, intent, quietThink = false) {
    const A = AstraTalk.A;
    const generation = AstraTalk.generation;
    AstraTalk.busy = true;
    AstraTalk.recordUntil = 0; // этот разговор запомнит сайт
    A.setEmotion('thinking');
    if (!quietThink) A.say(AstraTalk.phrase('v_think'), 'thinking', [], 1500, true);
    let r = null;
    try { r = await AstraTalk.ask(text, audio); } catch (e) { console.error('astra talk', e); }
    if (generation !== AstraTalk.generation) return;
    // герой: своих боёв мало — тогда сильные сейчас герои
    if (intent === 'hero' && r?.text && /нет|недостаточно|нечего|мало (матчей|боёв)/i.test(r.text) && !/\d+%/.test(r.text)) {
      try { const m = await AstraTalk.ask('Какие герои сейчас сильнее?', null); if (m?.text && m.intent !== 'unknown') r = m; } catch {}
    }
    if (generation !== AstraTalk.generation) return;
    AstraTalk.busy = false;
    // сайт распознал точнее, и это типичная фраза — сделать дело заготовкой
    const heard = r?.heard || text;
    const again = intentOf(heard);
    if (r?.heard) AstraTalk.showHeard(r.heard, true);
    const live = r?.intent === 'llm' && !!r.text; // ответила Astra-персонаж (нейросеть)
    // точный текст с сервера — своя команда, а персонаж не ответил? её и выполнить заготовкой
    if (again && !quietThink && !live) { AstraTalk.localTurn(again, heard, !r); return; }
    // живого ответа нет, а фраза знакомая (болтовня) — заготовкой
    if (!live && intent && !quietThink) { AstraTalk.localTurn(intent, heard, !r); return; }
    if (!r?.text) { A.say(AstraTalk.phrase(AstraTalk.offline() ? 'v_offline' : 'v_notheard'), 'shy', [], 0, true); AstraTalk.follow(); return; }
    // нейросеть недоступна и правила не поняли — своя озвученная фраза вместо «Этого я пока не умею…»
    if (r.intent === 'unknown') { A.say(AstraTalk.phrase('v_unknown'), 'shy', [], 0, true); AstraTalk.follow(); return; }
    const emotion = EMOTIONS.includes(r.emotion) ? r.emotion : 'happy';
    // дела по просьбе — по очереди, после её слов
    const deeds = (r.actions || []).filter((a) => ACTIONS.has(a)).slice(0, 3);
    // игрок просил дело, а нейросеть только ответила словами — всё равно сделать
    const asked = [again, intent].find((x) => x && ACTIONS.has(x));
    if (asked && !deeds.includes(asked) && !quietThink) deeds.unshift(asked);
    // прятки — её слова не нужны (могла выдать, где спрячется): скажет своё «Раз, два, три — ищи меня!»
    if (!deeds.includes('hide')) {
      if (r.audio) A.sayVoiced(r.text, emotion, r.audio);
      else A.say(r.text, emotion, [], Math.min(20000, 4000 + r.text.length * 60), true);
    }
    deeds.slice(0, 3).forEach((a, i) => A.later(() => AstraTalk.act(a), 300 + i * 2500));
    AstraTalk.follow();
  }


  static headers() {
    const h = { Accept: 'application/json' };
    try { const tk = Stats.currentToken?.(); if (tk) h.Authorization = 'Bearer ' + tk; } catch {}
    return h;
  }
  // { text, emotion, audio (data:audio/mpeg;base64,…) | null, heard }
  static async ask(text, audio, extra = {}) {
    if (!AstraEars.online()) return null;
    const generation = AstraTalk.generation;
    const base = `${Stats.origin}/stats/backend/api/astra`;
    try {
      const form = new FormData();
      form.append('q', text || '');
      form.append('lang', 'ru');
      if (audio && AstraTalk.cloud()) form.append('audio', audio, 'phrase.wav');
      const ctx = AstraTalk.ctx();
      if (ctx.length) form.append('ctx', JSON.stringify(ctx));
      try { form.append('scene', JSON.stringify({ ...AstraTalk.scene(), ...(extra.scene || {}) })); } catch {}
      if (extra.event) form.append('event', extra.event);
      // не висеть на плохой связи: 10 с — и считать сайт недоступным на минуту
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      if (ctrl) AstraTalk.activeRequests.add(ctrl);
      const timer = ctrl ? setTimeout(() => ctrl.abort(), ASK_TIMEOUT) : 0;
      let res;
      try { res = await fetch(`${base}/launcher/v1/talk`, { method: 'POST', headers: AstraTalk.headers(), body: form, credentials: 'omit', redirect: 'error', signal: ctrl?.signal }); }
      catch (e) { if (generation !== AstraTalk.generation) return null; AstraTalk.offlineUntil = Date.now() + OFFLINE_MS; throw e; }
      finally { clearTimeout(timer); AstraTalk.activeRequests.delete(ctrl); }
      if (generation !== AstraTalk.generation) return null;
      AstraTalk.offlineUntil = res.status >= 500 ? Date.now() + OFFLINE_MS : 0;
      if (res.ok) {
        if (ctx.length) AstraTalk.turns = []; // сайт их записал в память разговора
        const d = await res.json();
        if (!AstraEars.online() || generation !== AstraTalk.generation) return null;
        const x = d?.talk || d;
        if (x?.ms) console.debug('astra talk, мс:', x.ms); // где уходит время: stt / answer / tts / total
        if (x?.text) return { text: String(x.text), emotion: x.emotion, audio: x.audio || null, heard: x.heard || '', intent: String(x.intent || ''), actions: Array.isArray(x.actions) ? x.actions.map(String) : [] };
        if (x?.heard) return { text: '', heard: String(x.heard) };
      }
    } catch (e) { console.warn('astra talk endpoint', e); }
    // запасной путь — текстовый чат сайта (сайт недоступен — и он тоже, не ждать второй раз)
    if (generation !== AstraTalk.generation || !text || AstraTalk.offline()) return null;
    const id = Number(App.storage?.data?.id) || 0;
    if (!id) return null;
    const fallback = new AbortController();
    AstraTalk.activeRequests.add(fallback);
    const timer = setTimeout(() => fallback.abort(), ASK_TIMEOUT);
    let res;
    try { res = await fetch(`${base}/player/${id}/ask?q=${encodeURIComponent(text)}`, { headers: AstraTalk.headers(), credentials: 'omit', signal: fallback.signal, redirect: 'error' }); }
    finally { clearTimeout(timer); AstraTalk.activeRequests.delete(fallback); }
    if (!res.ok) return null;
    const d = await res.json();
    if (!AstraEars.online() || generation !== AstraTalk.generation) return null;
    const ans = d?.answer || d?.data?.answer;
    const t = Array.isArray(ans?.text) ? ans.text.join(' ') : String(ans?.text || '');
    return t ? { text: t, emotion: 'happy', audio: null, intent: String(ans?.intent || '') } : null;
  }
}
