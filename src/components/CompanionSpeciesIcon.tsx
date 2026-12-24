import type { CompanionSpecies } from '../types/models';

interface CompanionSpeciesIconProps {
  species: CompanionSpecies;
  className?: string;
}

/**
 * Crisp 16x16 pixel-art SVG companion portraits with Band 1 dark silhouettes
 * and Band 4 bright highlights so every species reads unmistakably in B&W mode.
 */
export function CompanionSpeciesIcon({ species, className = 'w-6 h-6' }: CompanionSpeciesIconProps) {
  if (species === 'cat') {
    return (
      <svg
        viewBox="0 0 16 16"
        className={className}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Pointed cat ears */}
        <rect x="4" y="2" width="2" height="2" fill="#181D1B" />
        <rect x="10" y="2" width="2" height="2" fill="#181D1B" />
        <rect x="5" y="3" width="1" height="1" fill="#FFFDF6" />
        <rect x="10" y="3" width="1" height="1" fill="#FFFDF6" />
        {/* Head */}
        <rect x="4" y="4" width="8" height="4" fill="#6F7A77" />
        <rect x="3" y="5" width="1" height="2" fill="#181D1B" />
        <rect x="12" y="5" width="1" height="2" fill="#181D1B" />
        {/* Bright Band 4 eyes & nose */}
        <rect x="5" y="5" width="1" height="1" fill="#FFFFFF" />
        <rect x="10" y="5" width="1" height="1" fill="#FFFFFF" />
        <rect x="7" y="6" width="2" height="1" fill="#EFECE4" />
        {/* Band 4 cozy scarf */}
        <rect x="4" y="8" width="8" height="1" fill="#FFFDF6" />
        {/* Sitting body & curled bright tail */}
        <rect x="5" y="9" width="6" height="4" fill="#5A6461" />
        <rect x="4" y="13" width="8" height="1" fill="#181D1B" />
        <rect x="11" y="10" width="2" height="2" fill="#5A6461" />
        <rect x="12" y="8" width="2" height="2" fill="#FFFDF6" />
      </svg>
    );
  }

  if (species === 'owl') {
    return (
      <svg
        viewBox="0 0 16 16"
        className={className}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Ear tufts */}
        <rect x="4" y="2" width="2" height="1" fill="#181D1B" />
        <rect x="10" y="2" width="2" height="1" fill="#181D1B" />
        {/* Round owl body */}
        <rect x="4" y="3" width="8" height="9" fill="#5B534B" />
        <rect x="3" y="5" width="1" height="5" fill="#181D1B" />
        <rect x="12" y="5" width="1" height="5" fill="#181D1B" />
        {/* Bright Band 4 facial disc & eyes */}
        <rect x="5" y="4" width="2" height="2" fill="#FFFDF6" />
        <rect x="9" y="4" width="2" height="2" fill="#FFFDF6" />
        <rect x="6" y="5" width="1" height="1" fill="#141816" />
        <rect x="9" y="5" width="1" height="1" fill="#141816" />
        {/* Beak */}
        <rect x="7" y="6" width="2" height="1" fill="#F2C86B" />
        {/* Bright Band 4 speckled belly */}
        <rect x="6" y="8" width="4" height="3" fill="#EFECE4" />
        <rect x="7" y="9" width="2" height="1" fill="#8C8378" />
        {/* Perch feet */}
        <rect x="5" y="12" width="2" height="1" fill="#F2C86B" />
        <rect x="9" y="12" width="2" height="1" fill="#F2C86B" />
        <rect x="3" y="13" width="10" height="1" fill="#181D1B" />
      </svg>
    );
  }

  if (species === 'sprout') {
    return (
      <svg
        viewBox="0 0 16 16"
        className={className}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Glowing Band 4 twin sprout leaves */}
        <rect x="5" y="2" width="2" height="2" fill="#FFFDF6" />
        <rect x="9" y="2" width="2" height="2" fill="#C7E8CB" />
        <rect x="7" y="3" width="2" height="2" fill="#7FB086" />
        {/* Dew glint */}
        <rect x="5" y="2" width="1" height="1" fill="#FFFFFF" />
        {/* Round mossy spirit body with dark outline */}
        <rect x="4" y="5" width="8" height="1" fill="#181D1B" />
        <rect x="3" y="6" width="10" height="6" fill="#6E9D75" />
        <rect x="2" y="7" width="1" height="4" fill="#181D1B" />
        <rect x="13" y="7" width="1" height="4" fill="#181D1B" />
        {/* Bright Band 4 crown highlight & eyes */}
        <rect x="5" y="6" width="6" height="1" fill="#B5DFBA" />
        <rect x="5" y="8" width="1" height="2" fill="#141816" />
        <rect x="10" y="8" width="1" height="2" fill="#141816" />
        <rect x="5" y="8" width="1" height="1" fill="#FFFFFF" />
        <rect x="10" y="8" width="1" height="1" fill="#FFFFFF" />
        {/* Little blush/feet */}
        <rect x="4" y="12" width="8" height="1" fill="#181D1B" />
        <rect x="5" y="12" width="2" height="1" fill="#FFFDF6" />
        <rect x="9" y="12" width="2" height="1" fill="#FFFDF6" />
      </svg>
    );
  }

  // Default: Fox
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Pointed dark-tipped fox ears */}
      <rect x="3" y="2" width="2" height="2" fill="#181D1B" />
      <rect x="11" y="2" width="2" height="2" fill="#181D1B" />
      <rect x="4" y="3" width="1" height="1" fill="#FFFDF6" />
      <rect x="11" y="3" width="1" height="1" fill="#FFFDF6" />
      {/* Fox head */}
      <rect x="3" y="4" width="10" height="4" fill="#DF8F52" />
      <rect x="4" y="7" width="8" height="1" fill="#FFFDF6" />
      {/* Eyes & nose */}
      <rect x="5" y="5" width="1" height="1" fill="#181D1B" />
      <rect x="10" y="5" width="1" height="1" fill="#181D1B" />
      <rect x="7" y="7" width="2" height="1" fill="#181D1B" />
      {/* Body & Band 4 fluffy bright tail tip */}
      <rect x="5" y="8" width="6" height="4" fill="#CE7E43" />
      <rect x="6" y="8" width="4" height="2" fill="#FFFDF6" />
      <rect x="11" y="9" width="2" height="3" fill="#DF8F52" />
      <rect x="12" y="8" width="2" height="2" fill="#FFFFFF" />
      <rect x="4" y="12" width="8" height="1" fill="#181D1B" />
    </svg>
  );
}
