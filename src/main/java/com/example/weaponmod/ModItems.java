package com.example.weaponmod;

import net.minecraft.client.renderer.block.model.ModelResourceLocation;
import net.minecraft.creativetab.CreativeTabs;
import net.minecraft.item.Item;
import net.minecraft.item.ItemSword;
import net.minecraft.item.ItemStack;
import net.minecraftforge.client.event.ModelRegistryEvent;
import net.minecraftforge.client.model.ModelLoader;
import net.minecraftforge.common.util.EnumHelper;
import net.minecraftforge.event.RegistryEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.relauncher.Side;

import java.util.ArrayList;
import java.util.List;

@Mod.EventBusSubscriber(modid = WeaponMod.MODID)
public class ModItems
{
    // Tool materials
    public static final Item.ToolMaterial STEEL = EnumHelper.addToolMaterial("STEEL", 2, 500, 7.0F, 3.0F, 12);
    public static final Item.ToolMaterial OBSIDIAN = EnumHelper.addToolMaterial("OBSIDIAN", 3, 150, 8.0F, 4.0F, 8);
    public static final Item.ToolMaterial RUBY = EnumHelper.addToolMaterial("RUBY", 2, 350, 9.0F, 3.5F, 18);
    public static final Item.ToolMaterial EMERALD = EnumHelper.addToolMaterial("EMERALD", 2, 400, 8.0F, 3.5F, 14);

    public static final List<Item> ITEMS = new ArrayList<>();

    // Ingots / gems
    public static final Item STEEL_INGOT = registerItem(new Item(), "steel_ingot");

    // Firearms
    public static final Item BULLET = registerItem(new Item(), "bullet");
    public static final Item PISTOL = registerItem(new GunItem("pistol", 8.0F, 15, 64.0D, 0.4F), "pistol");
    public static final Item RIFLE = registerItem(new GunItem("rifle", 12.0F, 25, 128.0D, 0.6F), "rifle");
    public static final Item OBSIDIAN_SHARD = registerItem(new Item(), "obsidian_shard");
    public static final Item RUBY_GEM = registerItem(new Item(), "ruby");

    // Swords
    public static final Item STEEL_SWORD = registerItem(new ItemSword(STEEL), "steel_sword");
    public static final Item OBSIDIAN_SWORD = registerItem(new ItemSword(OBSIDIAN), "obsidian_sword");
    public static final Item RUBY_SWORD = registerItem(new ItemSword(RUBY), "ruby_sword");
    public static final Item EMERALD_SWORD = registerItem(new ItemSword(EMERALD), "emerald_sword");

    private static Item registerItem(Item item, String name)
    {
        item.setRegistryName(WeaponMod.MODID, name);
        item.setUnlocalizedName(WeaponMod.MODID + "." + name);
        item.setCreativeTab(CreativeTabs.COMBAT);
        ITEMS.add(item);
        return item;
    }

    @SubscribeEvent
    public static void registerItems(RegistryEvent.Register<Item> event)
    {
        for (Item item : ITEMS)
        {
            event.getRegistry().register(item);
        }
    }

    @Mod.EventBusSubscriber(modid = WeaponMod.MODID, value = Side.CLIENT)
    public static class ClientEvents
    {
        @SubscribeEvent
        public static void registerModels(ModelRegistryEvent event)
        {
            for (Item item : ITEMS)
            {
                ModelLoader.setCustomModelResourceLocation(item, 0,
                        new ModelResourceLocation(item.getRegistryName(), "inventory"));
            }
        }
    }
}
