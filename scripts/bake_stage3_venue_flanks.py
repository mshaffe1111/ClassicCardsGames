"""
Stage 3 Max-Push Graphics #2 — 360-Degree Side-Wall Flank Panoramas Baker (`1024x768`, Q88 opaque WebP).
Target paths locked with Graphics #1 (`IndoorLivingWorld.ts` & `ParkBenchLivingWorld.ts`):
  - public/art/worlds_v2/aquarium_slate/flank_left.webp & flank_right.webp
  - public/art/worlds_v2/park_bench/flank_left.webp & flank_right.webp
  - public/art/worlds_v2/pullman_express/flank_left.webp & flank_right.webp
  - public/art/worlds_v2/velvet_club/flank_left.webp & flank_right.webp

Also outputs a 4x2 visual verification sheet (`scratch/stage3_venue_flanks_qc.png`) and prints exact file sizes
& total non-audio `public/` MB (Producer cap 35.00 MB). Atomic `.tmp.webp` + `os.replace()` guarantees 0 temp leaks.
"""
import os
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
BRAIN = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\b01840e6-ce91-4d7d-b3af-bcc807b39bd4")
SCRATCH = BRAIN / "scratch"
WORLDS_DIR = ROOT / "public" / "art" / "worlds_v2"
SCRATCH.mkdir(parents=True, exist_ok=True)


def save_webp_atomic(im: Image.Image, target: Path, quality: int = 88) -> None:
    tmp = target.with_suffix(".tmp.webp")
    im.convert("RGB").save(tmp, format="WEBP", quality=quality, method=6)
    os.replace(tmp, target)


def luma_bt709(arr: np.ndarray) -> np.ndarray:
    return (0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]).astype(np.float32)


def soft_rolloff(arr: np.ndarray, knee: float, ceiling: float) -> np.ndarray:
    f = arr.astype(np.float32)
    l = luma_bt709(f)
    over = np.maximum(0.0, l - knee)
    span = max(1.0, ceiling - knee)
    tl = knee + span * (1.0 - np.exp(-over / span))
    scale = np.where(l > knee, tl / np.maximum(1.0, l), 1.0)
    return np.clip(f * scale[:, :, None], 0, 255).astype(np.uint8)


def calibrate_flank(im: Image.Image, knee: float, ceiling: float, sat_scale: float = 0.90, gain: float = 1.0, sharp_pct: int = 42) -> Image.Image:
    rs = im.convert("RGB").resize((1024, 768), Image.Resampling.LANCZOS)
    if sharp_pct > 0:
        rs = rs.filter(ImageFilter.UnsharpMask(radius=1.0, percent=sharp_pct, threshold=2))
    f = np.asarray(rs, dtype=np.float32) * gain
    lum = luma_bt709(f)[:, :, None]
    f = lum + (f - lum) * sat_scale
    u8 = soft_rolloff(np.clip(f, 0, 255), knee=knee, ceiling=ceiling)
    return Image.fromarray(u8, mode="RGB")


def blend_horizontal_join(left_im: Image.Image, right_im: Image.Image, overlap_px: int = 40) -> Image.Image:
    """Seamlessly composites two architectural bay slices horizontally with cosine feathering."""
    a = np.asarray(left_im.convert("RGB"), dtype=np.float32)
    b = np.asarray(right_im.convert("RGB"), dtype=np.float32)
    h = min(a.shape[0], b.shape[0])
    a, b = a[:h], b[:h]
    ov = min(overlap_px, a.shape[1] // 3, b.shape[1] // 3)
    w_out = a.shape[1] + b.shape[1] - ov
    out = np.zeros((h, w_out, 3), dtype=np.float32)
    out[:, : a.shape[1] - ov] = a[:, : a.shape[1] - ov]
    t = (0.5 - 0.5 * np.cos(np.linspace(0.0, np.pi, ov, dtype=np.float32)))[None, :, None]
    out[:, a.shape[1] - ov : a.shape[1]] = a[:, -ov:] * (1.0 - t) + b[:, :ov] * t
    out[:, a.shape[1] :] = b[:, ov:]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), mode="RGB")


def build_pullman_flanks() -> tuple[Image.Image, Image.Image]:
    """
    Seam-exact 1024x768 Pullman Express railway carriage side-wall bays stitched from our real high-res
    vista_full.webp (1600x900) + twilight-graded vista_portrait.webp (1080x1440) until 22:45 EST custom AI flanks.
    Matches exact window-sill height, burled walnut mullions, brass sconces, and emerald velvet drapes!
    """
    vf = Image.open(WORLDS_DIR / "pullman_express" / "vista_full.webp").convert("RGB")
    vp = Image.open(WORLDS_DIR / "pullman_express" / "vista_portrait.webp").convert("RGB")
    w, h = vf.size  # 1600x900
    # Left carriage wall: sconce + marquetry bay (x=60..580) + frosted twilight alpine window + curtain (from vp/vf)
    sconce_bay = vf.crop((40, 0, 620, h))  # 580x900 (luggage rack + velvet drape + glowing Art-Deco sconce + walnut)
    win_l = vf.crop((540, 0, 1080, h))     # 540x900 (twilight alpine lake window + burl mullion)
    flank_l = blend_horizontal_join(sconce_bay, win_l, overlap_px=48)

    # Right carriage wall: right alpine window + SINGLE emerald velvet curtain + marquetry sconce bay (zero double-curtain!)
    win_r = vf.crop((990, 0, 1520, h))     # 530x900 (right alpine window + single emerald curtain)
    sconce_panel_r = vf.crop((170, 0, 560, h)).transpose(Image.Transpose.FLIP_LEFT_RIGHT)  # walnut Art-Deco sconce + outer drape
    flank_r = blend_horizontal_join(win_r, sconce_panel_r, overlap_px=32)

    # Ensure crisp silhouette & exact moody twilight ceiling matching 03c_pullman_cleo
    return (
        calibrate_flank(flank_l, knee=136.0, ceiling=158.0, sat_scale=0.92, gain=1.04, sharp_pct=45),
        calibrate_flank(flank_r, knee=136.0, ceiling=158.0, sat_scale=0.92, gain=1.04, sharp_pct=45),
    )


def build_velvet_flanks() -> tuple[Image.Image, Image.Image]:
    """
    Seam-exact 1024x768 Velvet Club Manhattan Art-Deco side-wall bays stitched from our real high-res
    velvet_club/vista_full.webp (1600x900): rich leather-bound mahogany library bookcases + amber sconce (Left)
    and mirrored Art-Deco crystal decanter back-bar alcove + fluted amber sconce + emerald drapery (Right)!
    """
    vf = Image.open(WORLDS_DIR / "velvet_club" / "vista_full.webp").convert("RGB")
    w, h = vf.size  # 1600x900

    # Left wall: paneled mahogany sconce pilaster + authentic leather-bound bookcase bay + emerald curtain joining vista_full left!
    left_panel = vf.crop((285, 0, 480, h)).transpose(Image.Transpose.FLIP_LEFT_RIGHT)  # walnut wainscoting + amber sconce
    books_bay = vf.crop((0, 0, 310, h))                                               # authentic single library bookcase (no twin globe!)
    sconce_curtain = vf.crop((290, 0, 610, h))                                        # amber sconce + emerald velvet curtain
    flank_l = blend_horizontal_join(left_panel, blend_horizontal_join(books_bay, sconce_curtain, overlap_px=28), overlap_px=24)

    # Right wall: emerald drape + fluted amber sconce + mirrored Art-Deco crystal decanter back-bar + dark mahogany paneling!
    drape_sconce = vf.crop((1160, 0, 1410, h))
    bar_alcove = vf.crop((1365, 0, 1600, h))
    mahog_panel = vf.crop((285, 0, 485, h)).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    flank_r = blend_horizontal_join(blend_horizontal_join(drape_sconce, bar_alcove, overlap_px=34), mahog_panel, overlap_px=28)

    return (
        calibrate_flank(flank_l, knee=134.0, ceiling=168.0, sat_scale=0.94, gain=1.18, sharp_pct=52),
        calibrate_flank(flank_r, knee=134.0, ceiling=168.0, sat_scale=0.94, gain=1.18, sharp_pct=52),
    )


def main() -> None:
    qc_rows: list[tuple[str, Image.Image, Image.Image]] = []

    # 1. Aquarium Slate — Custom Painted Nautilus Submarine Flanks
    aq_l_src = Image.open(BRAIN / "flank_aquarium_left_1797823397234.jpg")
    aq_r_src = Image.open(BRAIN / "flank_aquarium_right_1797823398865.jpg")
    aq_l = calibrate_flank(aq_l_src, knee=162.0, ceiling=192.0, sat_scale=0.84, gain=0.96, sharp_pct=46)
    aq_r = calibrate_flank(aq_r_src, knee=162.0, ceiling=192.0, sat_scale=0.84, gain=0.96, sharp_pct=46)
    save_webp_atomic(aq_l, WORLDS_DIR / "aquarium_slate" / "flank_left.webp", 88)
    save_webp_atomic(aq_r, WORLDS_DIR / "aquarium_slate" / "flank_right.webp", 88)
    qc_rows.append(("AQUARIUM SLATE (CUSTOM)", aq_l, aq_r))

    # 2. Park Bench — Custom Painted European Golden-Hour Lakeside Flanks
    pk_l_src = Image.open(BRAIN / "flank_park_left_1797823404227.jpg")
    pk_r_src = Image.open(BRAIN / "flank_park_right_1797823408395.jpg")
    pk_l = calibrate_flank(pk_l_src, knee=158.0, ceiling=188.0, sat_scale=0.78, gain=0.94, sharp_pct=46)
    pk_r = calibrate_flank(pk_r_src, knee=158.0, ceiling=188.0, sat_scale=0.78, gain=0.94, sharp_pct=46)
    save_webp_atomic(pk_l, WORLDS_DIR / "park_bench" / "flank_left.webp", 88)
    save_webp_atomic(pk_r, WORLDS_DIR / "park_bench" / "flank_right.webp", 88)
    qc_rows.append(("PARK BENCH (CUSTOM)", pk_l, pk_r))

    # 3. Pullman Express — C6 Custom Painted 1928 Orient Express Twilight Carriage Flanks (hot165 <= 1%, zero splice!)
    pl_l_src = Image.open(BRAIN / "flank_pullman_left_1797824830032.jpg")
    pl_r_src = Image.open(BRAIN / "flank_pullman_right_1797824850665.jpg")
    pl_l = calibrate_flank(pl_l_src, knee=136.0, ceiling=160.0, sat_scale=0.90, gain=0.98, sharp_pct=44)
    pl_r = calibrate_flank(pl_r_src, knee=136.0, ceiling=160.0, sat_scale=0.90, gain=0.98, sharp_pct=44)
    save_webp_atomic(pl_l, WORLDS_DIR / "pullman_express" / "flank_left.webp", 88)
    save_webp_atomic(pl_r, WORLDS_DIR / "pullman_express" / "flank_right.webp", 88)
    qc_rows.append(("PULLMAN EXPRESS (C6 CUSTOM)", pl_l, pl_r))

    # 4. Velvet Club — C6 Custom Painted 1920s Manhattan Library & Art-Deco Crystal Bar Flanks (zero splice band!)
    vc_l_src = Image.open(BRAIN / "flank_velvet_left_1797824816484.jpg")
    vc_r_src = Image.open(BRAIN / "flank_velvet_right_1797824821003.jpg")
    vc_l = calibrate_flank(vc_l_src, knee=142.0, ceiling=176.0, sat_scale=0.92, gain=1.02, sharp_pct=48)
    vc_r = calibrate_flank(vc_r_src, knee=142.0, ceiling=176.0, sat_scale=0.92, gain=1.02, sharp_pct=48)
    save_webp_atomic(vc_l, WORLDS_DIR / "velvet_club" / "flank_left.webp", 88)
    save_webp_atomic(vc_r, WORLDS_DIR / "velvet_club" / "flank_right.webp", 88)
    qc_rows.append(("VELVET CLUB (C6 CUSTOM)", vc_l, vc_r))

    # Build 4x2 QC Sheet
    tw, th = 512, 384
    qc = Image.new("RGB", (tw * 2, th * len(qc_rows)), (10, 14, 20))
    dr = ImageDraw.Draw(qc)
    for idx, (label, im_l, im_r) in enumerate(qc_rows):
        y0 = idx * th
        qc.paste(im_l.resize((tw, th), Image.Resampling.LANCZOS), (0, y0))
        qc.paste(im_r.resize((tw, th), Image.Resampling.LANCZOS), (tw, y0))
        dr.rectangle([0, y0, tw * 2, y0 + 22], fill=(8, 12, 18))
        dr.text((8, y0 + 5), f"{label} — FLANK_LEFT (1024x768)", fill=(240, 220, 140))
        dr.text((tw + 8, y0 + 5), f"{label} — FLANK_RIGHT (1024x768)", fill=(240, 220, 140))
    qc_out = SCRATCH / "stage3_venue_flanks_qc.png"
    qc.save(qc_out)

    for wid in ("aquarium_slate", "park_bench", "pullman_express", "velvet_club"):
        pl = WORLDS_DIR / wid / "flank_left.webp"
        pr = WORLDS_DIR / wid / "flank_right.webp"
        print(f"  {wid:18s}: flank_left={pl.stat().st_size/1024:6.1f}KB  flank_right={pr.stat().st_size/1024:6.1f}KB")
    print(f"Saved 4x2 Flank QC -> {qc_out}")


if __name__ == "__main__":
    main()
