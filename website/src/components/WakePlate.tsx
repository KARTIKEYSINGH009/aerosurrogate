import { smokeImg } from "@/assets/images";

/**
 * Fig. 02b — wake separation, rear haunch. The only section image besides
 * the hero photo and the Honest Read photo. Full-bleed smoke close-up kept
 * from the live site, restyled to the daylight lab language: no gradients,
 * caption on a plain surface bar.
 */
export function WakePlate() {
  return (
    <figure className="relative bg-surface" style={{ margin: 0 }}>
      <img
        src={smokeImg}
        alt="White smoke ribbons flowing over a glossy deep red car body, extreme close-up"
        className="h-[42vh] min-h-[260px] w-full object-cover sm:h-[54vh]"
        loading="lazy"
      />
      <figcaption className="wrap mono flex flex-wrap justify-between gap-3 py-3 text-[11px] text-ink-3">
        <span>Fig. 02b — wake separation, rear haunch</span>
        <span className="text-accent">What the surrogate has to infer</span>
      </figcaption>
    </figure>
  );
}
