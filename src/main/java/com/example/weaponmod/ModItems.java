package com.example.weaponmod;

import net.minecraft.client.renderer.block.model.ModelResourceLocation;
import net.minecraft.creativetab.CreativeTabs;
import net.minecraft.item.Item;
import net.minecraft.item.ItemBlock;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Mod.EventBusSubscriber(modid = WeaponMod.MODID)
public class ModItems
{
    // Tool materials
    public static final Item.ToolMaterial STEEL = EnumHelper.addToolMaterial("STEEL", 2, 500, 7.0F, 3.0F, 12);
    public static final Item.ToolMaterial OBSIDIAN = EnumHelper.addToolMaterial("OBSIDIAN", 3, 150, 8.0F, 4.0F, 8);
    public static final Item.ToolMaterial RUBY = EnumHelper.addToolMaterial("RUBY", 2, 350, 9.0F, 3.5F, 18);
    public static final Item.ToolMaterial EMERALD = EnumHelper.addToolMaterial("EMERALD", 2, 400, 8.0F, 3.5F, 14);

    public static final List<Item> ITEMS = new ArrayList<>();
    public static final Map<String, Item> GUN_ITEMS = new HashMap<>();

    // Ingots / gems
    public static final Item STEEL_INGOT = registerItem(new Item(), "steel_ingot");

    // Firearms
    public static final Item BULLET = registerItem(new Item(), "bullet");
    public static final Item SHOTGUN_SHELL = registerItem(new Item(), "shotgun_shell");
    public static final Item SNIPER_BULLET = registerItem(new Item(), "sniper_bullet");

    // Magazines
    public static final Item PISTOL_MAG = registerItem(new MagazineItem("pistol_mag", "pistol", 12), "pistol_mag");
    public static final Item RIFLE_MAG = registerItem(new MagazineItem("rifle_mag", "rifle", 30), "rifle_mag");
    public static final Item SHOTGUN_MAG = registerItem(new MagazineItem("shotgun_mag", "shotgun", 6), "shotgun_mag");
    public static final Item SNIPER_MAG = registerItem(new MagazineItem("sniper_mag", "sniper", 5), "sniper_mag");

    // Attachments
    public static final Item SCOPE_BASIC = registerItem(new AttachmentItem("scope_basic", AttachmentItem.Slot.SCOPE, 1.0F, 0.6F, 4.0F), "scope_basic");
    public static final Item GRIP_VERTICAL = registerItem(new AttachmentItem("grip_vertical", AttachmentItem.Slot.GRIP, 0.7F, 0.85F, 1.0F), "grip_vertical");
    public static final Item STOCK_LIGHT = registerItem(new AttachmentItem("stock_light", AttachmentItem.Slot.STOCK, 0.8F, 0.9F, 1.0F), "stock_light");
    public static final Item MUZZLE_SUPPRESSOR = registerItem(new AttachmentItem("muzzle_suppressor", AttachmentItem.Slot.MUZZLE, 0.9F, 0.95F, 1.0F), "muzzle_suppressor");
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
        // dynamic guns from JSON packs
        for (GunDefinition def : GunRegistry.GUNS)
        {
            GunItem gun = new GunItem(def);
            event.getRegistry().register(gun);
            GUN_ITEMS.put(def.name, gun);
            ITEMS.add(gun);
        }
        // block items
        for (net.minecraft.block.Block b : ModBlocks.BLOCKS)
        {
            ItemBlock ib = new ItemBlock(b);
            ib.setRegistryName(b.getRegistryName());
            event.getRegistry().register(ib);
            ITEMS.add(ib);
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
