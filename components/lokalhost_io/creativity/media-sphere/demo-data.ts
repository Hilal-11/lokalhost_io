import type { SphereItem } from "./media-sphere";

/* Demo content only — not part of the registry item. Photos: Unsplash. Videos: Pexels / MDN (CC0). */

const unsplash = (id: string, w = 640) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;

const img = (id: string, alt: string): SphereItem => ({ id, type: "image", src: unsplash(id), alt });

/** Lab & science set for the hero demo — 31 images + 3 videos. The first items land nearest the centre. */
export const labItems: SphereItem[] = [
  img("1581093450021-4a7360e9a6b5", "Researchers working together in a laboratory"),
  img("1617155093730-a8bf47be792d", "Gloved hand holding a glass beaker"),
  img("1603126857599-f6e157fa2fe6", "Ball-and-stick model of a molecule"),
  {
    id: "video-pipette",
    type: "video",
    src: "https://videos.pexels.com/video-files/3195394/3195394-hd_1280_720_25fps.mp4",
    poster: unsplash("1614935151651-0bea6508db6b"),
    alt: "Scientist pipetting samples into a well plate",
  },
  img("1582719471384-894fbb16e074", "Scientist looking through a microscope"),
  img("1532094349884-543bc11b234d", "Clean glassware on a white lab bench"),
  img("1576086213369-97a306d36557", "Fluorescent cells under a microscope"),
  img("1581595219315-a187dd40c322", "Researcher examining scans with tweezers"),
  img("1554475901-4538ddfbccc2", "Pouring coloured liquids between flasks"),
  {
    id: "video-dna",
    type: "video",
    src: "https://videos.pexels.com/video-files/3191572/3191572-hd_1280_720_25fps.mp4",
    poster: unsplash("1628595351029-c2bf17511435"),
    alt: "Rotating DNA double helix",
  },
  img("1579154204601-01588f351e67", "Long laboratory corridor lined with equipment"),
  img("1559757175-0eb30cd8c063", "Anatomical model of a human brain"),
  img("1576671081837-49000212a370", "Vials and laboratory glassware"),
  img("1614935151651-0bea6508db6b", "Scientist pipetting into sample tubes"),
  img("1581093588401-fbb62a02f120", "Researcher wearing safety goggles"),
  img("1576086476234-1103be98f096", "Stained cells with visible nuclei"),
  img("1581091226825-a6a2a5aee158", "Engineer at a laboratory workstation"),
  img("1518152006812-edab29b069ac", "A row of microscopes"),
  {
    id: "video-flower",
    type: "video",
    src: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
    poster: unsplash("1465146344425-f00d5f5c8f07"),
    alt: "Time-lapse of a flower opening",
  },
  img("1507413245164-6160d8298b31", "Glowing plasma filaments"),
  img("1628595351029-c2bf17511435", "DNA double helix illustration"),
  img("1530026405186-ed1f139313f8", "Anatomical model of a human heart"),
  img("1631556097152-c39479bbff93", "Microscopic view of a neural network"),
  img("1584036561566-baf8f5f1b144", "3D rendering of virus particles"),
  img("1579165466741-7f35e4755660", "Dropper releasing liquid into a vial"),
  img("1532187643603-ba119ca4109e", "Purple solution poured into a flask"),
  img("1606206873764-fd15e242df52", "Lab automation equipment in blue light"),
  img("1582560475093-ba66accbc424", "Gloved hands handling samples"),
  img("1575503802870-45de6a6217c8", "Test tubes with green liquid"),
  img("1636466497217-26a8cbeaf0aa", "E = mc² written on a chalkboard"),
  img("1543286386-713bdd548da4", "A hand-drawn graph with a ruler"),
  img("1453733190371-0a9bedd82893", "Chalkboard covered in equations"),
  img("1462331940025-496dfbfc7564", "A nebula in deep space"),
  img("1446776811953-b23d57bd21aa", "Earth seen from orbit"),
];

/** Landscape photography set for the portfolio and compact demos. */
export const photoItems: SphereItem[] = [
  img("1501785888041-af3ef285b470", "Turquoise mountain lake with a small boat"),
  img("1506905925346-21bda4d32df4", "Peaks above a sea of clouds at sunset"),
  img("1470071459604-3b5ec3a7fe05", "Mist rolling over green hills"),
  img("1441974231531-c6227db76b6e", "Sunlight through a tall forest"),
  img("1469474968028-56623f02e42e", "Hiker on a rock above a hazy valley"),
  img("1500530855697-b586d89ba3ee", "Desert road between red cliffs"),
  img("1507525428034-b723cf961d3e", "Soft waves on a beach at sunrise"),
  img("1472214103451-9374bd1c798e", "Green valley with a stone circle"),
  img("1426604966848-d7adac402bff", "Granite cliff above a meadow"),
  img("1433086966358-54859d0ed716", "Waterfall under a stone bridge"),
  img("1418065460487-3e41a6c84dc5", "Pine forest fading into fog"),
  img("1447752875215-b2761acb3c5d", "Wooden bridge into a green forest"),
  img("1465146344425-f00d5f5c8f07", "Red poppies in a wheat field"),
  img("1490730141103-6cac27aaab94", "Silhouette on a lake at sunset"),
  img("1519681393784-d120267933ba", "Milky Way over snowy mountains"),
  img("1464822759023-fed622ff2c3b", "Alpine lake below rugged peaks"),
  img("1454496522488-7a8e488e8606", "Snow-covered mountain range"),
  img("1500534314209-a25ddb2bd429", "Layered hills in soft haze"),
  img("1475924156734-496f6cac6ec1", "Pink sky over a calm shoreline"),
  img("1494500764479-0c8f2919a3d8", "Lone tree on a purple lake"),
  img("1493246507139-91e8fad9978e", "Mountains reflected in a glacial lake"),
  img("1439066615861-d1af74d74000", "Wooden pier on a blue lake"),
  img("1502082553048-f009c37129b9", "Broad tree in a green field"),
  img("1511884642898-4c92249e20b6", "River winding through misty pines"),
];
