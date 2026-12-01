import { smokeImg } from "@/assets/images";

/**
 * Fig. 02b — wake separation, rear haunch. The only section image besides
 * the hero photo. Full-bleed smoke close-up kept from the live site.
 */
export function WakePlate() {
  return (
    <figure className="relative">
      <img
        src={smokeImg}
        alt="White smoke ribbons flowing over a glossy deep red car body, extreme close-up"
        className="h-[42vh] min-h-[260px] w-full object-cover sm:h-[54vh]"
        loading="lazy"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-abyss/85 via-abyss/20 to-abyss/60" />
      <div className="absolute inset-0 bg-gradient-to-t from-abyss/90 via-transparent to-transparent" />
      <figcaption className="label absolute bottom-4 left-5 right-5 flex flex-wrap justify-between gap-3 text-paper/80 sm:left-8 sm:right-8 lg:left-14 lg:right-14">
        <span>Fig. 02b — wake separation, rear haunch</span>
        <span className="text-laser">What the surrogate has to infer</span>
      </figcaption>
    </figure>
  );
}
