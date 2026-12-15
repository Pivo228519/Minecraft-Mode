package com.example.weaponmod;

import net.minecraft.item.Item;

public class MagazineItem extends Item
{
    private final String gunName;
    private final int capacity;

    public MagazineItem(String name, String gunName, int capacity)
    {
        this.gunName = gunName;
        this.capacity = capacity;
        setUnlocalizedName(WeaponMod.MODID + "." + name);
        setCreativeTab(net.minecraft.creativetab.CreativeTabs.COMBAT);
        setMaxStackSize(64);
    }

    public String getGunName() { return gunName; }
    public int getCapacity() { return capacity; }
}
