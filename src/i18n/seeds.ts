import type { Lang } from './strings';

export interface Seed {
  id: string;
  title: string;
  text: string;
  /** Paragraphs of unrelated text that make up this seed's Noise. */
  noise: string[];
}

type Topic = 'bees' | 'chess' | 'bicycles' | 'volcanoes' | 'postal' | 'coffee' | 'tides' | 'glass';

const PARAGRAPHS: Record<Lang, Record<Topic, string>> = {
  en: {
    bees: 'A honeybee colony can hold tens of thousands of workers, a few hundred drones and a single queen. Workers change jobs as they age: young bees clean cells and feed larvae, middle-aged bees build comb and guard the entrance, and the oldest bees fly out to forage. A forager may visit hundreds of flowers on one trip, and when she finds a rich patch she returns to the hive and performs a waggle dance. The angle of the dance tells her sisters the direction of the flowers relative to the sun, and the length of the waggle tells them the distance. Nectar is passed from bee to bee, fanned by their wings until most of the water evaporates, and finally sealed under a thin cap of wax as honey for the winter.',
    chess: 'Chess openings have names that sound like places and people: the Sicilian Defence, the Queen’s Gambit, the Ruy Lopez, the Caro-Kann. In the first moves, players try to control the centre of the board, develop their knights and bishops, and bring the king to safety by castling. A gambit offers a pawn early in exchange for faster development or an open line of attack. Masters memorise long sequences of moves, but they also learn the ideas behind them, so they know what to do when an opponent leaves the familiar path. Endgames follow their own logic: with few pieces left, the king becomes an active fighter, and a single passed pawn can decide the whole game.',
    bicycles: 'Keeping a bicycle in good shape takes only a few minutes a week. Tyres should be pumped to the pressure printed on their sidewall, because soft tyres make pedalling harder and pinch more easily on kerbs. The chain needs a drop of oil on each link, followed by a wipe with a clean rag so that dirt does not stick to it. Brakes are checked by squeezing the levers: they should feel firm and stop well before touching the handlebar. If the gears skip, the cable may have stretched, and a small turn of the barrel adjuster usually brings it back. Once a year, wheels can be trued, bearings greased and worn brake pads replaced, so that the bike stays quiet and safe for many more years.',
    volcanoes: 'Volcanoes form where molten rock from deep inside the Earth finds a way to the surface. Some, like the shield volcanoes of Hawaii, release runny lava that flows for kilometres and builds wide, gentle slopes over thousands of years. Others, built from layers of ash and thick lava, erupt explosively when gas pressure inside them becomes too high. Scientists watch for small earthquakes, changes in the shape of the ground and new gases escaping from vents, all of which can signal that magma is rising. Volcanic soil is often very fertile, which is why farms and villages grow on the slopes of volcanoes despite the danger, and why some of the world’s finest vineyards sit on old lava fields.',
    postal: 'Before the postage stamp, letters were usually paid for by the person who received them, and the price depended on the distance and the number of sheets. Many people refused letters they could not afford, and some families agreed on secret marks on the outside so that the receiver could read a short message without paying. In 1840 a small black stamp showing a young queen changed this: senders paid a flat rate in advance, no matter how far the letter went. Post offices spread quickly, mail coaches gave way to railways, and later to aircraft. Collectors still hunt for rare stamps with printing errors, and a single misprinted stamp can sell for more than a house.',
    coffee: 'Coffee grows on shrubs that prefer the mild temperatures and steady rain of tropical highlands. The fruit, called a cherry, ripens from green to deep red, and each one holds two seeds that become coffee beans. Pickers often harvest by hand, choosing only the ripe cherries and returning to the same plants several times. After picking, the beans are dried in the sun or washed in tanks to remove the fruit, then sorted, bagged and shipped. Roasting turns the pale green beans brown and creates hundreds of aroma compounds. Light roasts keep more of the fruit and flower notes, while dark roasts bring out flavours of chocolate, caramel and smoke.',
    tides: 'Tides rise and fall because the Moon and the Sun pull on the oceans. The Moon is much closer, so its pull matters more, and it creates two bulges of water: one on the side of the Earth facing the Moon and one on the opposite side. As the Earth turns, most coasts pass through both bulges and see two high tides and two low tides each day. When the Sun and the Moon line up, at new moon and full moon, the tides are stronger and are called spring tides. When they pull at right angles, the tides are weaker and are called neap tides. In narrow bays, the water can rise by more than ten metres between low and high tide.',
    glass: 'Glass is made mostly from sand, heated with soda ash and limestone until the mixture melts into a glowing liquid. Glassblowers gather a ball of this liquid on the end of a long metal pipe and blow into it, turning and shaping the bubble with wooden blocks, wet newspaper and metal tools. Colour comes from small amounts of metal: cobalt gives blue, copper gives green or turquoise, and gold, surprisingly, gives a deep red. A finished piece must cool slowly in a special oven, sometimes for a whole night, because glass that cools too fast keeps hidden stresses and can crack days later. Window glass today is made by floating molten glass on a bath of liquid tin, which leaves it perfectly flat.',
  },
  pt: {
    bees: 'Uma colmeia de abelhas pode abrigar dezenas de milhares de operárias, algumas centenas de zangões e uma única rainha. As operárias mudam de tarefa conforme envelhecem: as mais jovens limpam os alvéolos e alimentam as larvas, as de meia-idade constroem favos e vigiam a entrada, e as mais velhas saem para buscar alimento. Uma campeira pode visitar centenas de flores numa só viagem e, quando encontra um lugar rico, volta à colmeia e faz uma dança do requebrado. O ângulo da dança indica às irmãs a direção das flores em relação ao sol, e a duração do requebrado indica a distância. O néctar passa de abelha em abelha, é abanado pelas asas até perder quase toda a água e, por fim, é selado sob uma fina camada de cera como mel para o inverno.',
    chess: 'As aberturas de xadrez têm nomes que lembram lugares e pessoas: a Defesa Siciliana, o Gambito da Dama, a Ruy López, a Caro-Kann. Nos primeiros lances, os jogadores tentam controlar o centro do tabuleiro, desenvolver cavalos e bispos e proteger o rei com o roque. Um gambito oferece um peão logo no início em troca de um desenvolvimento mais rápido ou de uma linha aberta de ataque. Os mestres decoram longas sequências de lances, mas também aprendem as ideias por trás delas, para saber o que fazer quando o adversário sai do caminho conhecido. Os finais seguem uma lógica própria: com poucas peças no tabuleiro, o rei vira um lutador ativo, e um único peão passado pode decidir a partida inteira.',
    bicycles: 'Manter uma bicicleta em bom estado leva só alguns minutos por semana. Os pneus devem ser calibrados com a pressão impressa na lateral, porque pneus murchos deixam a pedalada mais pesada e furam com mais facilidade no meio-fio. A corrente precisa de uma gota de óleo em cada elo, seguida de uma passada de pano limpo para que a sujeira não grude. Os freios são testados apertando as manetes: elas devem ficar firmes e frear bem antes de encostar no guidão. Se as marchas pulam, o cabo pode ter esticado, e um pequeno giro no regulador costuma resolver. Uma vez por ano, vale alinhar as rodas, engraxar os rolamentos e trocar as sapatas gastas, para que a bicicleta continue silenciosa e segura por muitos anos.',
    volcanoes: 'Os vulcões se formam onde a rocha derretida das profundezas da Terra encontra um caminho até a superfície. Alguns, como os vulcões em escudo do Havaí, liberam uma lava fluida que escorre por quilômetros e constrói encostas largas e suaves ao longo de milhares de anos. Outros, feitos de camadas de cinza e lava espessa, entram em erupção de forma explosiva quando a pressão dos gases fica alta demais. Os cientistas observam pequenos tremores, mudanças no formato do terreno e novos gases saindo das fendas, sinais de que o magma pode estar subindo. O solo vulcânico costuma ser muito fértil, e por isso fazendas e vilas crescem nas encostas apesar do perigo, e alguns dos melhores vinhedos do mundo ficam sobre antigos campos de lava.',
    postal: 'Antes do selo postal, as cartas costumavam ser pagas por quem as recebia, e o preço dependia da distância e do número de folhas. Muita gente recusava cartas que não podia pagar, e algumas famílias combinavam marcas secretas do lado de fora para que o destinatário lesse um recado curto sem pagar nada. Em 1840, um pequeno selo preto com o retrato de uma jovem rainha mudou isso: o remetente pagava uma tarifa fixa antecipada, qualquer que fosse a distância. As agências de correio se espalharam depressa, as diligências deram lugar às ferrovias e, mais tarde, aos aviões. Colecionadores ainda caçam selos raros com erros de impressão, e um único selo com defeito pode valer mais do que uma casa.',
    coffee: 'O café cresce em arbustos que preferem as temperaturas amenas e a chuva regular das serras tropicais. O fruto, chamado de cereja, amadurece do verde ao vermelho intenso, e cada um guarda duas sementes que viram grãos de café. Muitas vezes a colheita é feita à mão, escolhendo só as cerejas maduras e voltando aos mesmos pés várias vezes. Depois da colheita, os grãos secam ao sol ou são lavados em tanques para tirar a polpa, e então são separados, ensacados e embarcados. A torra deixa marrons os grãos verde-claros e cria centenas de compostos de aroma. As torras claras guardam mais notas de fruta e de flor, enquanto as escuras trazem sabores de chocolate, caramelo e fumaça.',
    tides: 'As marés sobem e descem porque a Lua e o Sol puxam os oceanos. A Lua está muito mais perto, então sua atração pesa mais, e ela cria dois bojos de água: um do lado da Terra voltado para a Lua e outro do lado oposto. Conforme a Terra gira, a maioria dos litorais passa pelos dois bojos e tem duas marés altas e duas marés baixas por dia. Quando o Sol e a Lua se alinham, na lua nova e na lua cheia, as marés ficam mais fortes e são chamadas de marés de sizígia. Quando puxam em ângulo reto, as marés ficam mais fracas e são chamadas de marés de quadratura. Em baías estreitas, a água pode subir mais de dez metros entre a maré baixa e a alta.',
    glass: 'O vidro é feito principalmente de areia, aquecida com barrilha e calcário até a mistura derreter num líquido incandescente. Os sopradores juntam uma bola desse líquido na ponta de um longo tubo de metal e sopram, girando e moldando a bolha com blocos de madeira, jornal molhado e ferramentas de metal. A cor vem de pequenas quantidades de metal: o cobalto dá o azul, o cobre dá o verde ou o turquesa e o ouro, por incrível que pareça, dá um vermelho profundo. Uma peça pronta precisa esfriar devagar num forno especial, às vezes por uma noite inteira, porque o vidro que esfria rápido demais guarda tensões escondidas e pode rachar dias depois. O vidro das janelas hoje é feito boiando vidro derretido sobre um banho de estanho líquido, o que o deixa perfeitamente plano.',
  },
};

const SEED_DEFS: Record<Lang, { id: string; title: string; text: string; noise: Topic[] }[]> = {
  en: [
    {
      id: 'capitals',
      title: 'Capitals',
      text: 'Paris is the capital of France. Rome is the capital of Italy. Madrid is the capital of',
      noise: ['bees', 'chess', 'bicycles', 'volcanoes', 'coffee', 'tides', 'glass'],
    },
    {
      id: 'lighthouse',
      title: 'Lighthouse',
      text: 'Every evening, the old lighthouse keeper climbed the ninety steps to the lamp room. When he reached the top, he',
      noise: ['bees', 'chess', 'bicycles', 'volcanoes', 'postal', 'coffee', 'glass'],
    },
    {
      id: 'bread',
      title: 'Bread',
      text: 'To bake a simple loaf of bread, you only need four ingredients: flour, water, salt and',
      noise: ['chess', 'bicycles', 'volcanoes', 'postal', 'tides', 'glass', 'bees'],
    },
    {
      id: 'letter',
      title: 'Team letter',
      text: 'Dear team,\n\nThank you all for your hard work this quarter. I am happy to announce that',
      noise: ['bees', 'volcanoes', 'coffee', 'tides', 'glass', 'chess', 'bicycles'],
    },
  ],
  pt: [
    {
      id: 'capitals',
      title: 'Capitais',
      text: 'Paris é a capital da França. Roma é a capital da Itália. Madri é a capital da',
      noise: ['bees', 'chess', 'bicycles', 'volcanoes', 'coffee', 'tides', 'glass'],
    },
    {
      id: 'lighthouse',
      title: 'Farol',
      text: 'Toda noite, o velho faroleiro subia os noventa degraus até a sala da lâmpada. Quando chegava ao topo, ele',
      noise: ['bees', 'chess', 'bicycles', 'volcanoes', 'postal', 'coffee', 'glass'],
    },
    {
      id: 'bread',
      title: 'Pão',
      text: 'Para assar um pão simples, você só precisa de quatro ingredientes: farinha, água, sal e',
      noise: ['chess', 'bicycles', 'volcanoes', 'postal', 'tides', 'glass', 'bees'],
    },
    {
      id: 'letter',
      title: 'Carta à equipe',
      text: 'Querida equipe,\n\nObrigado a todos pelo trabalho dedicado neste trimestre. Tenho o prazer de anunciar que',
      noise: ['bees', 'volcanoes', 'coffee', 'tides', 'glass', 'chess', 'bicycles'],
    },
  ],
};

export function seedsFor(lang: Lang): Seed[] {
  return SEED_DEFS[lang].map((s) => ({ ...s, noise: s.noise.map((t) => PARAGRAPHS[lang][t]) }));
}

/** Text for the `?fake` test mode, so the fake model produces plausible words. */
export function fakeCorpus(lang: Lang): string {
  return [...SEED_DEFS[lang].map((s) => s.text), ...Object.values(PARAGRAPHS[lang])].join(' ');
}
