// Département du joueur et adaptation du climat et des floraisons.
//
// Le jeu ne doit pas imposer la Mayenne à tout le monde : chaque joueur
// choisit son département, et le jeu adapte les repères à sa zone de
// climat (décalage des floraisons, températures, pluie, disette d'été,
// floraisons d'automne). Ce sont des repères généraux par grande zone,
// pas une météo locale : l'altitude, la côte ou la ville comptent aussi
// en vrai, et les fiches le disent.

export type ClimateZoneId =
  | "nord" | "ouest" | "centre" | "est" | "sud-ouest" | "sud-interieur"
  | "mediterraneen" | "corse" | "montagne" | "tropical" | "plaine";

export interface ClimateProfile {
  id: ClimateZoneId;
  label: string; // climat en mots simples
  desc: string; // ce que ça change pour la ruche, en mots simples
  shiftDays: number; // floraisons décalées : + = plus tard, - = plus tôt
  seasonScale: number; // saison compressée (>1, montagne) ou étirée (<1, Sud)
  tempOffsetC: number; // écart de température par rapport à une plaine de l'Ouest
  rainFactor: number; // fréquence de pluie relative
  summerDearth: number; // 0..1 : creux de floraison en plein été (sécheresse)
  autumnBoost: number; // floraisons d'automne plus généreuses (Sud)
  flowFloor: number; // plancher d'apports toute l'année (tropical)
  succession: string; // succession des floraisons, pour les missions
  hausseTiming: string; // quand préparer la première hausse, chez ce joueur
  floraisons: { period: string; text: string }[]; // almanach
  flowersByMonth: string[]; // calendrier mois par mois (12 entrées)
}

export const CLIMATE_PROFILES: Record<ClimateZoneId, ClimateProfile> = {
  nord: {
    id: "nord",
    label: "climat océanique frais du Nord",
    desc: "Printemps plus tardif et plus frais, floraisons décalées d'environ deux semaines, hiver doux mais humide. La colonie démarre plus lentement : patience avant la première hausse.",
    shiftDays: 12, seasonScale: 1.04, tempOffsetC: -1.5, rainFactor: 1.15,
    summerDearth: 0, autumnBoost: 1, flowFloor: 0,
    succession: "du saule en mars au lierre en octobre, avec le colza plutôt en mai",
    hausseTiming: "avant le colza, plutôt fin avril-début mai dans le Nord",
    floraisons: [
      { period: "Mars", text: "saule et noisetier, premiers pollens les jours doux, reprise de ponte prudente." },
      { period: "Avril", text: "pissenlit et fruitiers, la colonie démarre, souvent plus tard que dans l'Ouest." },
      { period: "Mai", text: "colza en grande miellée, puis acacia en fin de mois." },
      { period: "Juin-juillet", text: "tilleul, ronce et trèfle, jours longs, population au maximum." },
      { period: "Juillet-août", text: "tournesol par endroits, fin des grandes miellées." },
      { period: "Septembre-octobre", text: "lierre et aster, dernières réserves avant l'hiver." },
    ],
    flowersByMonth: [
      "Presque rien dehors ; noisetier en fin de mois les années douces.",
      "Noisetier, premiers saules les jours doux : le premier pollen rentre timidement.",
      "Saule et prunellier : le pollen relance le couvain, démarrage plus tardif qu'à l'ouest.",
      "Pissenlit et fruitiers : la colonie démarre fort, colza qui s'annonce.",
      "Colza en pleine floraison puis acacia : grande miellée, miel clair qui cristallise vite.",
      "Tilleul, ronce et trèfle : miellées d'été, jours longs.",
      "Fin du tilleul, tournesol par endroits : dernières grandes miellées.",
      "Tournesol et disette possible entre miellées.",
      "Lierre et aster : dernières réserves avant l'hiver.",
      "Lierre en fin de floraison, puis plus grand-chose.",
      "Rien à butiner : la colonie vit sur ses réserves.",
      "Aucune floraison : repos du rucher.",
    ],
  },
  ouest: {
    id: "ouest",
    label: "climat océanique doux de l'Ouest",
    desc: "Hiver doux et humide, printemps précoce, floraisons étalées dans le bocage et les prairies. C'est le repère de base du jeu, celui de la Mayenne et de la Bretagne.",
    shiftDays: 0, seasonScale: 1, tempOffsetC: 0, rainFactor: 1.05,
    summerDearth: 0, autumnBoost: 1, flowFloor: 0,
    succession: "du saule en février-mars au lierre en septembre-octobre, en passant par le colza d'avril et l'acacia de mai",
    hausseTiming: "avant le colza de début avril si la colonie suit",
    floraisons: [
      { period: "Février-mars", text: "noisetier et saule, premiers pollens jaunes, reprise de ponte." },
      { period: "Avril", text: "pissenlit et fruitiers, pollen orange et crème, la colonie démarre fort." },
      { period: "Avril-mai", text: "colza, grande miellée, miel clair qui cristallise vite." },
      { period: "Mi-mai", text: "acacia, miel liquide et doux, très recherché." },
      { period: "Juin", text: "tilleul, ronce et trèfle." },
      { period: "Fin juin-juillet", text: "châtaignier, miel foncé et corsé ; tournesol en juillet-août." },
      { period: "Septembre-octobre", text: "lierre et aster, dernières réserves avant l'hiver." },
    ],
    flowersByMonth: [
      "Presque rien dehors ; noisetier en fin de mois les années douces.",
      "Noisetier, premiers saules : le premier pollen rentre les jours doux.",
      "Saule, prunellier, premiers fruitiers : pollen abondant.",
      "Colza en pleine floraison dès le début du mois, pissenlit et fruitiers : grande miellée de printemps.",
      "Fin du colza puis acacia : grandes miellées, miel qui monte vite.",
      "Tilleul, ronce, trèfle : miellées d'été, jours longs.",
      "Châtaignier, tournesol : dernières grandes miellées.",
      "Tournesol, bruyère par endroits, disette possible entre miellées.",
      "Lierre, aster : dernières réserves avant l'hiver.",
      "Lierre en fin de floraison, puis plus grand-chose.",
      "Rien à butiner : la colonie vit sur ses réserves.",
      "Aucune floraison : repos du rucher.",
    ],
  },
  centre: {
    id: "centre",
    label: "climat de plaine du Centre",
    desc: "Printemps un peu plus tardif qu'à l'ouest, étés plus chauds et plus secs, hiver modéré. Grandes cultures : grosses miellées courtes, puis des creux à surveiller.",
    shiftDays: 4, seasonScale: 1, tempOffsetC: 0.5, rainFactor: 0.95,
    summerDearth: 0.25, autumnBoost: 1, flowFloor: 0,
    succession: "du saule en mars au lierre en octobre, avec le colza d'avril et de belles miellées de grandes cultures",
    hausseTiming: "avant le colza, début à mi-avril dans le Centre",
    floraisons: [
      { period: "Mars", text: "saule, prunellier et premiers fruitiers, pollen pour relancer le couvain." },
      { period: "Avril", text: "colza et pissenlit : grande miellée de printemps des plaines cultivées." },
      { period: "Mai", text: "acacia puis aubépine, miel clair et liquide." },
      { period: "Juin", text: "tilleul, ronce et trèfle." },
      { period: "Juillet-août", text: "tournesol, puis creux de fin d'été si la sécheresse s'installe." },
      { period: "Septembre-octobre", text: "lierre et aster, dernières réserves avant l'hiver." },
    ],
    flowersByMonth: [
      "Presque rien dehors ; noisetier en fin de mois les années douces.",
      "Noisetier et premiers saules : le premier pollen rentre les jours doux.",
      "Saule, prunellier, premiers fruitiers : pollen abondant.",
      "Colza en floraison, pissenlit et fruitiers : grande miellée de printemps.",
      "Fin du colza puis acacia : grandes miellées, miel qui monte vite.",
      "Tilleul, ronce, trèfle : miellées d'été.",
      "Tournesol et châtaignier par endroits : dernières grandes miellées.",
      "Tournesol puis disette possible si l'été est sec.",
      "Lierre, aster : dernières réserves avant l'hiver.",
      "Lierre en fin de floraison, puis plus grand-chose.",
      "Rien à butiner : la colonie vit sur ses réserves.",
      "Aucune floraison : repos du rucher.",
    ],
  },
  est: {
    id: "est",
    label: "climat continental de l'Est",
    desc: "Hiver froid, printemps qui démarre plus tard puis va vite, été chaud. La colonie hiverne en grappe serrée plus longtemps, et les miellées de forêt (tilleul, châtaignier, miellat de sapin) comptent beaucoup.",
    shiftDays: 10, seasonScale: 1.05, tempOffsetC: -1, rainFactor: 0.95,
    summerDearth: 0.15, autumnBoost: 1, flowFloor: 0,
    succession: "du saule en mars-avril au lierre en octobre, avec les miellées de forêt en juin-juillet",
    hausseTiming: "avant le colza, plutôt mi-avril dans l'Est",
    floraisons: [
      { period: "Mars-avril", text: "saule, prunellier puis fruitiers, démarrage plus tardif, ponte qui monte vite ensuite." },
      { period: "Avril-mai", text: "colza et pissenlit : grande miellée de printemps." },
      { period: "Mai-juin", text: "acacia puis tilleul, miel clair puis miel de tilleul frais." },
      { period: "Juin-juillet", text: "châtaignier et, en forêt, miellat de sapin les bonnes années." },
      { period: "Août", text: "tournesol par endroits, puis le calme de fin d'été." },
      { period: "Septembre-octobre", text: "lierre, dernières réserves avant un hiver souvent froid." },
    ],
    flowersByMonth: [
      "Rien dehors, hiver froid : la grappe tient chaud, on ne dérange pas.",
      "Noisetier en fin de mois les années douces ; sinon, patience.",
      "Saule et prunellier : le premier pollen relance le couvain, plus tard qu'à l'ouest.",
      "Fruitiers, pissenlit, colza qui démarre : la colonie monte en puissance.",
      "Colza puis acacia : grande miellée de printemps.",
      "Tilleul, ronce, trèfle : miellées d'été, forêt généreuse.",
      "Châtaignier et miellat de sapin en forêt : dernières grandes miellées.",
      "Tournesol par endroits, disette possible en fin d'été sec.",
      "Lierre : dernières réserves avant l'hiver froid.",
      "Lierre en fin de floraison, premières gelées possibles.",
      "Rien à butiner : la colonie vit sur ses réserves, grappe qui se serre.",
      "Aucune floraison : repos du rucher, hiver continental.",
    ],
  },
  "sud-ouest": {
    id: "sud-ouest",
    label: "climat océanique doux du Sud-Ouest",
    desc: "Hiver doux, printemps précoce, été chaud : les floraisons avancent d'environ une à deux semaines, la colonie démarre tôt et la première hausse se prépare dès mars.",
    shiftDays: -9, seasonScale: 0.97, tempOffsetC: 1.5, rainFactor: 0.95,
    summerDearth: 0.3, autumnBoost: 1.1, flowFloor: 0,
    succession: "du saule en février au lierre en octobre, avec le colza dès mars-avril et l'acacia fin avril",
    hausseTiming: "dès mars, avant le colza précoce du Sud-Ouest",
    floraisons: [
      { period: "Février", text: "noisetier et saule précoces, la ponte repart tôt." },
      { period: "Mars-avril", text: "fruitiers, pissenlit puis colza : la colonie démarre fort et tôt." },
      { period: "Fin avril-mai", text: "acacia, miel liquide et doux, très recherché." },
      { period: "Mai-juin", text: "tilleul puis châtaignier, miel foncé et corsé." },
      { period: "Juillet-août", text: "tournesol, puis creux de fin d'été si la chaleur assèche tout." },
      { period: "Septembre-octobre", text: "lierre et aster, belles dernières réserves avant un hiver doux." },
    ],
    flowersByMonth: [
      "Noisetier les années douces, sorties les jours ensoleillés.",
      "Noisetier et saule : le pollen rentre, la ponte repart tôt.",
      "Saule, prunellier, fruitiers : démarrage précoce, colza qui s'annonce.",
      "Colza, pissenlit et fruitiers : grande miellée de printemps, en avance sur l'Ouest.",
      "Acacia puis tilleul : grandes miellées, miel qui monte vite.",
      "Tilleul et châtaignier : miellées d'été, chaleur qui s'installe.",
      "Châtaignier puis tournesol : dernières grandes miellées.",
      "Tournesol puis disette possible sous la chaleur.",
      "Lierre et aster : dernières réserves avant l'hiver doux.",
      "Lierre en floraison, belles journées de butinage encore possibles.",
      "Presque rien à butiner : la colonie vit sur ses réserves.",
      "Repos du rucher, hiver doux : sorties de propreté les jours doux.",
    ],
  },
  "sud-interieur": {
    id: "sud-interieur",
    label: "climat du Sud intérieur",
    desc: "Printemps précoce, été chaud et sec, hiver modéré : floraisons avancées, mais un vrai creux de sécheresse en plein été à anticiper (eau proche, réserves surveillées).",
    shiftDays: -12, seasonScale: 0.95, tempOffsetC: 2, rainFactor: 0.8,
    summerDearth: 0.5, autumnBoost: 1.2, flowFloor: 0,
    succession: "des fruitiers de mars à l'arbousier et au lierre d'automne, avec un creux sec en plein été",
    hausseTiming: "dès mars, avant les premières grandes floraisons du Sud",
    floraisons: [
      { period: "Février-mars", text: "saule, amandier par endroits et fruitiers précoces, ponte qui repart tôt." },
      { period: "Avril", text: "colza par endroits, acacia précoce, aubépine : la colonie est déjà forte." },
      { period: "Mai-juin", text: "tilleul puis châtaignier, grandes miellées du Sud intérieur." },
      { period: "Juin-juillet", text: "lavande par endroits, puis la sécheresse installe un creux de floraison." },
      { period: "Août", text: "disette d'été fréquente : eau proche et réserves à surveiller de près." },
      { period: "Septembre-novembre", text: "lierre, bruyère d'automne et arbousier par endroits : la saison repart avant l'hiver." },
    ],
    flowersByMonth: [
      "Romarin et noisetier les jours doux, sorties fréquentes.",
      "Saule et premiers fruitiers : la ponte repart tôt.",
      "Fruitiers, prunellier, pissenlit : démarrage précoce et fort.",
      "Acacia précoce, colza par endroits : grande miellée de printemps.",
      "Tilleul qui s'annonce, ronce et trèfle : la colonie est au maximum.",
      "Châtaignier et lavande par endroits : grandes miellées, chaleur qui monte.",
      "Lavande puis sécheresse : le creux de floraison commence.",
      "Disette d'été : presque rien de frais, eau et réserves à surveiller.",
      "Lierre et bruyère d'automne : la saison repart doucement.",
      "Arbousier par endroits et lierre : belles dernières réserves.",
      "Arbousier en fin de floraison, puis le calme.",
      "Repos relatif, hiver modéré : sorties les jours doux.",
    ],
  },
  mediterraneen: {
    id: "mediterraneen",
    label: "climat méditerranéen",
    desc: "Hiver doux, printemps très précoce, été chaud et sec avec une vraie disette, puis de belles floraisons d'automne. La colonie démarre très tôt, souffre en août, et repart en septembre : le calendrier n'a rien à voir avec celui de la plaine de l'Ouest.",
    shiftDays: -18, seasonScale: 0.92, tempOffsetC: 3.5, rainFactor: 0.65,
    summerDearth: 0.75, autumnBoost: 1.5, flowFloor: 0,
    succession: "du romarin de janvier à l'arbousier de novembre, avec le grand creux sec de l'été",
    hausseTiming: "dès février-mars, avant les floraisons précoces du Sud",
    floraisons: [
      { period: "Janvier-février", text: "romarin et amandier : les abeilles butinent déjà les jours doux, la ponte repart très tôt." },
      { period: "Mars", text: "bruyère blanche, fruitiers et cistes qui s'annoncent : démarrage précoce et fort." },
      { period: "Avril-mai", text: "cistes, acacia et aubépine : grande miellée de printemps du Sud." },
      { period: "Juin", text: "lavande et châtaignier par endroits, miel parfumé très recherché." },
      { period: "Juillet-août", text: "sécheresse : disette d'été, eau proche indispensable, réserves à surveiller, pillage possible." },
      { period: "Septembre-novembre", text: "bruyère d'automne, lierre puis arbousier : la saison repart, belles réserves avant l'hiver doux." },
    ],
    flowersByMonth: [
      "Romarin en fleurs les jours doux : sorties et premier pollen, hiver doux.",
      "Romarin, amandier, premiers fruitiers : la ponte repart très tôt.",
      "Bruyère blanche et fruitiers : démarrage précoce, colonie déjà active.",
      "Cistes, acacia, aubépine : grande miellée de printemps du Sud.",
      "Fin des cistes, tilleul par endroits : la colonie est au maximum, chaleur qui monte.",
      "Lavande et châtaignier par endroits : miellée parfumée, puis la sécheresse arrive.",
      "Sécheresse : disette d'été, eau proche et ombrage comptent beaucoup.",
      "Disette d'été au plus fort : réserves à surveiller, entrée réduite contre le pillage.",
      "Bruyère d'automne et lierre : la saison repart après la sécheresse.",
      "Arbousier qui s'annonce, lierre : belles dernières réserves.",
      "Arbousier en floraison : dernière miellée avant l'hiver doux.",
      "Romarin les jours doux, repos relatif : sorties fréquentes.",
    ],
  },
  corse: {
    id: "corse",
    label: "climat méditerranéen de Corse",
    desc: "Hiver doux, maquis fleuri dès la fin de l'hiver, été sec avec disette, automne généreux (arbousier). Les floraisons sont très précoces et la saison est longue.",
    shiftDays: -16, seasonScale: 0.92, tempOffsetC: 3, rainFactor: 0.8,
    summerDearth: 0.7, autumnBoost: 1.5, flowFloor: 0,
    succession: "du romarin de janvier à l'arbousier de novembre, dans le maquis corse",
    hausseTiming: "dès février-mars, avant les floraisons du maquis",
    floraisons: [
      { period: "Janvier-février", text: "romarin et bruyère blanche qui s'annonce : butinage les jours doux." },
      { period: "Mars-avril", text: "bruyère blanche, cistes et asphodèle : grande miellée du maquis." },
      { period: "Mai", text: "châtaignier en montagne, cistes en fin de floraison." },
      { period: "Juin-juillet", text: "lavande et immortelle par endroits, puis la sécheresse." },
      { period: "Août", text: "disette d'été : eau proche, réserves surveillées." },
      { period: "Septembre-novembre", text: "bruyère d'automne puis arbousier : belles réserves avant l'hiver doux." },
    ],
    flowersByMonth: [
      "Romarin les jours doux, hiver doux : sorties fréquentes.",
      "Romarin et bruyère blanche qui démarre : la ponte repart tôt.",
      "Bruyère blanche et asphodèle : le maquis fleurit, démarrage fort.",
      "Cistes en pleine floraison : grande miellée du maquis.",
      "Châtaignier en altitude, fin des cistes : colonie au maximum.",
      "Lavande et immortelle par endroits, chaleur qui s'installe.",
      "Sécheresse : disette d'été, eau proche indispensable.",
      "Disette d'été : réserves à surveiller, entrée protégée.",
      "Bruyère d'automne : la saison repart après la sécheresse.",
      "Arbousier qui s'annonce : belles dernières réserves.",
      "Arbousier en floraison : dernière miellée de l'année.",
      "Romarin les jours doux, repos relatif.",
    ],
  },
  montagne: {
    id: "montagne",
    label: "climat de montagne",
    desc: "Hiver long et froid, printemps tardif, saison courte mais intense : les floraisons arrivent trois semaines plus tard qu'en plaine, la colonie doit hiverner avec de grosses réserves, et tout va vite en été.",
    shiftDays: 18, seasonScale: 1.12, tempOffsetC: -3.5, rainFactor: 1.1,
    summerDearth: 0, autumnBoost: 0.8, flowFloor: 0,
    succession: "du saule en avril aux prairies fleuries de l'été, saison courte et intense",
    hausseTiming: "plus tard qu'en plaine, quand les prairies et les fruitiers de montagne démarrent, souvent fin avril-mai",
    floraisons: [
      { period: "Avril", text: "saule et pissenlit tardifs, premiers pollens après un long hiver." },
      { period: "Mai", text: "fruitiers, érable et pissenlit des prairies : démarrage rapide quand la chaleur arrive." },
      { period: "Juin", text: "prairies fleuries, tilleul par endroits : la colonie monte très vite." },
      { period: "Juillet-août", text: "épilobe, rhododendron et lavande selon le massif : miellées de montagne courtes et intenses." },
      { period: "Août-septembre", text: "bruyère par endroits, puis la saison se referme vite." },
      { period: "Octobre-mars", text: "long hiver : grappe serrée, grosses réserves indispensables, on ne dérange pas." },
    ],
    flowersByMonth: [
      "Hiver de montagne : rien dehors, grappe serrée, on ne dérange pas.",
      "Encore l'hiver : soupeser sans ouvrir, candi seulement si la ruche est légère.",
      "Noisetier en vallée les années douces ; en altitude, patience.",
      "Saule et pissenlit tardifs : premier pollen après le long hiver.",
      "Fruitiers, érable, pissenlit des prairies : démarrage rapide.",
      "Prairies fleuries et tilleul par endroits : la colonie monte très vite.",
      "Épilobe, rhododendron, lavande selon le massif : miellées courtes et intenses.",
      "Fin des miellées d'altitude, bruyère par endroits : préparer l'hiver tôt.",
      "Dernières fleurs, nuits froides : vérifier les grosses réserves d'hivernage.",
      "Premières neiges possibles : grappe qui se forme, entrée réduite.",
      "Hiver installé : la colonie vit sur ses réserves.",
      "Long hiver de montagne : repos du rucher, matériel préparé au chaud.",
    ],
  },
  tropical: {
    id: "tropical",
    label: "climat tropical d'outre-mer",
    desc: "Pas de vrai hiver : les floraisons se succèdent presque toute l'année selon les pluies, la reine pond presque sans arrêt, et le varroa et les frelons profitent aussi de la chaleur. Repères simplifiés : en vrai, chaque île et chaque saison des pluies a son rythme.",
    shiftDays: -25, seasonScale: 0.85, tempOffsetC: 11, rainFactor: 1.3,
    summerDearth: 0.2, autumnBoost: 1.2, flowFloor: 0.35,
    succession: "des floraisons presque toute l'année, au rythme des pluies",
    hausseTiming: "dès que la colonie est forte et qu'une floraison démarre, presque toute l'année",
    floraisons: [
      { period: "Toute l'année", text: "floraisons qui se succèdent selon les pluies : la colonie butine presque sans pause." },
      { period: "Saison sèche", text: "souvent la plus favorable : belles miellées, récoltes possibles si la colonie est forte." },
      { period: "Saison des pluies", text: "sorties réduites les jours de pluie, réserves à surveiller, humidité dans la ruche." },
      { period: "Toute l'année", text: "ponte presque continue : le varroa se reproduit sans pause d'hiver, comptages réguliers indispensables." },
    ],
    flowersByMonth: [
      "Floraisons selon les pluies : butinage presque toute l'année.",
      "Floraisons selon les pluies : la colonie reste active.",
      "Floraisons selon les pluies : ponte presque continue.",
      "Floraisons selon les pluies : surveiller le varroa, sans pause d'hiver.",
      "Floraisons selon les pluies : belles miellées en saison sèche.",
      "Floraisons selon les pluies : eau proche et ombrage comptent.",
      "Floraisons selon les pluies : sorties réduites les jours de pluie.",
      "Floraisons selon les pluies : réserves à surveiller en saison humide.",
      "Floraisons selon les pluies : la colonie butine toujours.",
      "Floraisons selon les pluies : comptage varroa régulier.",
      "Floraisons selon les pluies : pas de grappe d'hiver.",
      "Floraisons selon les pluies : saison presque continue.",
    ],
  },
  plaine: {
    id: "plaine",
    label: "climat de plaine tempérée",
    desc: "Repère général en attendant ton département : printemps en mars-avril, grandes miellées au printemps et en été, hiver en grappe. Choisis ton département pour adapter les floraisons et le climat à chez toi.",
    shiftDays: 0, seasonScale: 1, tempOffsetC: 0, rainFactor: 1,
    summerDearth: 0, autumnBoost: 1, flowFloor: 0,
    succession: "du saule au lierre, au fil des saisons de plaine",
    hausseTiming: "avant la grande miellée de printemps si la colonie suit",
    floraisons: [
      { period: "Février-mars", text: "noisetier et saule, premiers pollens, reprise de ponte." },
      { period: "Avril-mai", text: "pissenlit, fruitiers, colza puis acacia : grandes miellées de printemps." },
      { period: "Juin-juillet", text: "tilleul, ronce, trèfle puis châtaignier et tournesol." },
      { period: "Septembre-octobre", text: "lierre et aster, dernières réserves avant l'hiver." },
    ],
    flowersByMonth: [
      "Presque rien dehors ; noisetier en fin de mois les années douces.",
      "Noisetier, premiers saules : le premier pollen rentre les jours doux.",
      "Saule, prunellier, premiers fruitiers : pollen abondant.",
      "Colza, pissenlit et fruitiers : grande miellée de printemps.",
      "Fin du colza puis acacia : grandes miellées.",
      "Tilleul, ronce, trèfle : miellées d'été.",
      "Châtaignier, tournesol : dernières grandes miellées.",
      "Tournesol, disette possible entre miellées.",
      "Lierre, aster : dernières réserves avant l'hiver.",
      "Lierre en fin de floraison, puis plus grand-chose.",
      "Rien à butiner : la colonie vit sur ses réserves.",
      "Aucune floraison : repos du rucher.",
    ],
  },
};

// Les 101 départements français et leur grande zone de climat.
// L'altitude et la côte comptent aussi en vrai : c'est un repère de jeu,
// expliqué comme tel au joueur.
const DEPARTMENT_ROWS: [string, string, ClimateZoneId][] = [
  ["01", "Ain", "est"], ["02", "Aisne", "nord"], ["03", "Allier", "centre"],
  ["04", "Alpes-de-Haute-Provence", "montagne"], ["05", "Hautes-Alpes", "montagne"],
  ["06", "Alpes-Maritimes", "mediterraneen"], ["07", "Ardèche", "sud-interieur"],
  ["08", "Ardennes", "est"], ["09", "Ariège", "montagne"], ["10", "Aube", "centre"],
  ["11", "Aude", "mediterraneen"], ["12", "Aveyron", "montagne"],
  ["13", "Bouches-du-Rhône", "mediterraneen"], ["14", "Calvados", "ouest"],
  ["15", "Cantal", "montagne"], ["16", "Charente", "sud-ouest"],
  ["17", "Charente-Maritime", "sud-ouest"], ["18", "Cher", "centre"],
  ["19", "Corrèze", "centre"], ["2A", "Corse-du-Sud", "corse"],
  ["2B", "Haute-Corse", "corse"], ["21", "Côte-d'Or", "est"],
  ["22", "Côtes-d'Armor", "ouest"], ["23", "Creuse", "centre"],
  ["24", "Dordogne", "sud-ouest"], ["25", "Doubs", "montagne"],
  ["26", "Drôme", "sud-interieur"], ["27", "Eure", "nord"],
  ["28", "Eure-et-Loir", "centre"], ["29", "Finistère", "ouest"],
  ["30", "Gard", "mediterraneen"], ["31", "Haute-Garonne", "sud-ouest"],
  ["32", "Gers", "sud-ouest"], ["33", "Gironde", "sud-ouest"],
  ["34", "Hérault", "mediterraneen"], ["35", "Ille-et-Vilaine", "ouest"],
  ["36", "Indre", "centre"], ["37", "Indre-et-Loire", "centre"],
  ["38", "Isère", "montagne"], ["39", "Jura", "montagne"],
  ["40", "Landes", "sud-ouest"], ["41", "Loir-et-Cher", "centre"],
  ["42", "Loire", "centre"], ["43", "Haute-Loire", "montagne"],
  ["44", "Loire-Atlantique", "ouest"], ["45", "Loiret", "centre"],
  ["46", "Lot", "sud-ouest"], ["47", "Lot-et-Garonne", "sud-ouest"],
  ["48", "Lozère", "montagne"], ["49", "Maine-et-Loire", "ouest"],
  ["50", "Manche", "ouest"], ["51", "Marne", "nord"],
  ["52", "Haute-Marne", "est"], ["53", "Mayenne", "ouest"],
  ["54", "Meurthe-et-Moselle", "est"], ["55", "Meuse", "est"],
  ["56", "Morbihan", "ouest"], ["57", "Moselle", "est"],
  ["58", "Nièvre", "centre"], ["59", "Nord", "nord"],
  ["60", "Oise", "nord"], ["61", "Orne", "ouest"],
  ["62", "Pas-de-Calais", "nord"], ["63", "Puy-de-Dôme", "montagne"],
  ["64", "Pyrénées-Atlantiques", "sud-ouest"], ["65", "Hautes-Pyrénées", "montagne"],
  ["66", "Pyrénées-Orientales", "mediterraneen"], ["67", "Bas-Rhin", "est"],
  ["68", "Haut-Rhin", "est"], ["69", "Rhône", "centre"],
  ["70", "Haute-Saône", "est"], ["71", "Saône-et-Loire", "centre"],
  ["72", "Sarthe", "ouest"], ["73", "Savoie", "montagne"],
  ["74", "Haute-Savoie", "montagne"], ["75", "Paris", "centre"],
  ["76", "Seine-Maritime", "nord"], ["77", "Seine-et-Marne", "centre"],
  ["78", "Yvelines", "centre"], ["79", "Deux-Sèvres", "ouest"],
  ["80", "Somme", "nord"], ["81", "Tarn", "sud-interieur"],
  ["82", "Tarn-et-Garonne", "sud-ouest"], ["83", "Var", "mediterraneen"],
  ["84", "Vaucluse", "mediterraneen"], ["85", "Vendée", "ouest"],
  ["86", "Vienne", "centre"], ["87", "Haute-Vienne", "centre"],
  ["88", "Vosges", "montagne"], ["89", "Yonne", "centre"],
  ["90", "Territoire de Belfort", "est"], ["91", "Essonne", "centre"],
  ["92", "Hauts-de-Seine", "centre"], ["93", "Seine-Saint-Denis", "centre"],
  ["94", "Val-de-Marne", "centre"], ["95", "Val-d'Oise", "centre"],
  ["971", "Guadeloupe", "tropical"], ["972", "Martinique", "tropical"],
  ["973", "Guyane", "tropical"], ["974", "La Réunion", "tropical"],
  ["976", "Mayotte", "tropical"],
];

export interface Department {
  code: string;
  name: string;
  zone: ClimateZoneId;
}

export const DEPARTMENTS: Department[] = DEPARTMENT_ROWS.map(([code, name, zone]) => ({ code, name, zone }));

/** Choix « autre lieu » : repère de plaine, sans imposer un département. */
export const OTHER_PLACE_CODE = "autre";

export function departmentByCode(code: string | null | undefined): Department | null {
  if (!code) return null;
  return DEPARTMENTS.find((d) => d.code === code) ?? null;
}

export function isValidDepartmentCode(code: string): boolean {
  return code === OTHER_PLACE_CODE || departmentByCode(code) != null;
}

export function climateProfileOf(code: string | null | undefined): ClimateProfile {
  const dept = departmentByCode(code);
  return dept ? CLIMATE_PROFILES[dept.zone] : CLIMATE_PROFILES.plaine;
}

/** Décalage des floraisons en mots simples, par rapport à une plaine de l'Ouest. */
export function climateShiftText(profile: ClimateProfile): string {
  if (profile.id === "tropical") return "presque toute l'année, au rythme des pluies";
  if (profile.shiftDays <= -14) return "environ deux à trois semaines plus tôt qu'en plaine de l'Ouest";
  if (profile.shiftDays <= -7) return "environ une à deux semaines plus tôt qu'en plaine de l'Ouest";
  if (profile.shiftDays >= 14) return "environ trois semaines plus tard qu'en plaine de l'Ouest, saison courte";
  if (profile.shiftDays >= 7) return "environ une à deux semaines plus tard qu'en plaine de l'Ouest";
  if (profile.shiftDays > 0) return "quelques jours plus tard qu'en plaine de l'Ouest";
  if (profile.shiftDays < 0) return "quelques jours plus tôt qu'en plaine de l'Ouest";
  return "au même rythme qu'une plaine de l'Ouest";
}

/**
 * Jour de l'année « ressenti » par les floraisons chez ce joueur :
 * décalé et saison compressée (montagne) ou étirée (Sud). C'est ce jour
 * effectif qui pilote apports, ponte et floraison affichée.
 */
export function effectiveDoy(profile: ClimateProfile, doy: number): number {
  const eff = 170 + (doy - 170) * profile.seasonScale - profile.shiftDays;
  return Math.max(0, Math.min(364, eff));
}

export interface DepartmentView {
  code: string;
  name: string;
  climateLabel: string;
  climateDesc: string;
  shiftText: string;
  succession: string;
  hausseTiming: string;
  floraisons: { period: string; text: string }[];
}

/** Vue envoyée à la page : département choisi, ou null si pas encore choisi. */
export function departmentView(code: string | null | undefined): DepartmentView | null {
  if (!code) return null;
  const profile = climateProfileOf(code);
  const dept = departmentByCode(code);
  return {
    code,
    name: dept ? dept.name : "Autre lieu",
    climateLabel: profile.label,
    climateDesc: profile.desc,
    shiftText: climateShiftText(profile),
    succession: profile.succession,
    hausseTiming: profile.hausseTiming,
    floraisons: profile.floraisons,
  };
}
