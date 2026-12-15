package com.example.weaponmod;

import net.minecraft.item.Item;

public class AttachmentItem extends Item
{
    public enum Slot { SCOPE, GRIP, STOCK, MUZZLE }

    private final Slot slot;
    private final float recoilMultiplier;
    private final float spreadMultiplier;
    private final float zoom; // 1.0 = none
    private final String name;

    public AttachmentItem(String name, Slot slot, float recoilMultiplier, float spreadMultiplier, float zoom)
    {
        this.name = name;
        this.slot = slot;
        this.recoilMultiplier = recoilMultiplier;
        this.spreadMultiplier = spreadMultiplier;
        this.zoom = zoom;
        setRegistryName(WeaponMod.MODID, name);
        setUnlocalizedName(WeaponMod.MODID + "." + name);
        setCreativeTab(net.minecraft.creativetab.CreativeTabs.COMBAT);
        setMaxStackSize(1);
    }

    public Slot getSlot() { return slot; }
    public float getRecoilMultiplier() { return recoilMultiplier; }
    public float getSpreadMultiplier() { return spreadMultiplier; }
    public float getZoom() { return zoom; }
    public String getAttachmentName() { return name; }
}
