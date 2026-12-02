import { TRIPLANE_IMAGES } from "@/lib/triplaneImages";
import type { DesignParams } from "@/neon/scene/CarModels";

/**
 * Fig. 02 — the triplane section, using the user's Gemini-generated
 * images, used exactly as generated (no cropping, no recoloring, no
 * redraws; only resized/compressed for web delivery):
 *
 *   Top:    the 3D isometric car.
 *   Middle: the three orthographic views in one image (side / plan /
 *           front), with the numbered labels as HTML above it.
 *   Bottom: the triplane feature volume (three orthogonal voxel
 *           planes) → the fused 3D feature volume voxel cube
 *           (56 × 25 × 14) → "FROM VIEWS TO Cd".
 *
 * The images are static illustrations, so the triplane no longer
 * morphs with the geometry sliders the way the old vector drawings
 * did. Schematic only: the images are illustrations, not a real
 * triplane extraction. The real triplane phase reads 128×128 depth
 * maps per plane from the mesh.
 */

const VIEWS: {
  n: string;
  name: string;
  plane: string;
  dims: string;
  desc: string;
}[] = [
  {
    n: "1",
    name: "SIDE VIEW",
    plane: "XY PLANE",
    dims: "56 × 14",
    desc: "Side elevation — length × height",
  },
  {
    n: "2",
    name: "PLAN VIEW",
    plane: "XZ PLANE",
    dims: "56 × 25",
    desc: "Plan outline — length × width",
  },
  {
    n: "3",
    name: "FRONT VIEW",
    plane: "YZ PLANE",
    dims: "25 × 14",
    desc: "Front face — width × height",
  },
];

export default function Triplane({ params }: { params: DesignParams }) {
  // The Gemini images are static illustrations; they do not morph with
  // the sliders. The prop is kept so the parent's <Triplane params />
  // call still type-checks.
  void params;
  return (
    <div className="w-full">
      {/* 3D isometric car */}
      <div className="flex flex-wrap gap-4">
        <div className="min-w-0 flex-1 basis-[420px]">
          <div className="label text-accent">3D GEOMETRY (ISOMETRIC VIEW)</div>
          <img
            src={TRIPLANE_IMAGES.isoCar}
            alt="Isometric 3D view of the car"
            className="mt-2 block w-full"
          />
        </div>
        <div
          className="w-[150px] shrink-0 border-l pl-4"
          style={{ borderColor: "var(--border-light)" }}
        >
          <div className="label text-ink">SAME GEOMETRY, THREE VIEWS</div>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
            Project the 3D shape into orthographic planes so the model sees
            consistent structure from every angle.
          </p>
        </div>
      </div>

      {/* Three orthographic views (one image, labels as HTML above it).
          The label columns match the views' positions in the image:
          side ~0-38%, plan ~38-76%, front ~76-100%. */}
      <div className="mt-6">
        <div className="grid grid-cols-[38%_38%_24%]">
          {VIEWS.map((v) => (
            <div key={v.n} className="min-w-0 pr-2">
              <div className="flex items-start gap-2">
                <span
                  className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-medium"
                  style={{ background: "rgba(29,78,216,0.10)", color: "#1d4ed8" }}
                >
                  {v.n}
                </span>
                <span className="min-w-0">
                  <span className="block font-mono text-[11px] font-medium tracking-[0.08em] text-accent">
                    {v.name}
                  </span>
                  <span className="mt-0.5 block font-mono text-[10px] tracking-[0.06em] text-ink-3">
                    {v.plane} – {v.dims}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">
                    {v.desc}
                  </span>
                </span>
              </div>
            </div>
          ))}
        </div>
        <img
          src={TRIPLANE_IMAGES.views}
          alt="Side, plan, and front orthographic views of the car"
          className="mt-2 block w-full"
        />
      </div>

      {/* Feature volume -> fused cube -> From views to Cd */}
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_20px_minmax(0,1fr)_minmax(0,0.85fr)]">
        <div className="min-w-0">
          <div className="label text-accent">TRIPLANE FEATURE VOLUME</div>
          <img
            src={TRIPLANE_IMAGES.featureVolume}
            alt="Triplane feature volume: three orthogonal planes with occupancy grids"
            className="mt-2 block w-full"
          />
        </div>
        <div
          className="hidden items-center justify-center pt-[120px] lg:flex"
          aria-hidden="true"
        >
          <span className="text-[20px] text-accent">→</span>
        </div>
        <div className="min-w-0">
          <div className="label text-accent">FUSED 3D FEATURE VOLUME</div>
          <div className="mt-1 font-mono text-[11px] tracking-[0.06em] text-ink">
            56 × 25 × 14
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
            Cobalt outlines mark the surface shell the encoder reads; the
            interior is the occupancy mass it has to infer.
          </p>
          <img
            src={TRIPLANE_IMAGES.fusedCube}
            alt="Fused 3D feature volume voxel cube"
            className="mt-2 block w-full"
          />
        </div>
        <div className="min-w-0">
          <div className="label text-accent">FROM VIEWS TO Cd</div>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
            The encoder reads 128×128 depth maps per plane. Feature grids are
            fused into a 3D volume and regressed to Cd. Voxel resolution: 56 ×
            25 × 14.
          </p>
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center gap-2 text-[12px] text-ink-2">
              <i
                className="h-3 w-3 rounded-[2px]"
                style={{ background: "#1d4ed8" }}
              />
              High occupancy
            </div>
            <div className="flex items-center gap-2 text-[12px] text-ink-2">
              <i
                className="h-3 w-3 rounded-[2px]"
                style={{ background: "rgba(29,78,216,0.45)" }}
              />
              Low occupancy
            </div>
            <div className="flex items-center gap-2 text-[12px] text-ink-2">
              <i
                className="h-3 w-3 rounded-[2px]"
                style={{ background: "rgba(29,78,216,0.12)" }}
              />
              Empty space
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
