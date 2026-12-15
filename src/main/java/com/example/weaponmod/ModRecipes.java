package com.example.weaponmod;

import net.minecraft.init.Items;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraftforge.fml.common.registry.GameRegistry;
import net.minecraft.util.ResourceLocation;

public class ModRecipes
{
    public static void init()
    {
        // steel ingot: iron ingot + coal
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "steel_ingot"),
                null,
                new ItemStack(ModItems.STEEL_INGOT),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.IRON_INGOT),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.COAL));

        // obsidian shard: 1 obsidian -> 4 shards
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "obsidian_shard"),
                null,
                new ItemStack(ModItems.OBSIDIAN_SHARD, 4),
                net.minecraft.item.crafting.Ingredient.fromStacks(new ItemStack(net.minecraft.init.Blocks.OBSIDIAN)));

        // ruby: 4 redstone -> 1 ruby
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "ruby"),
                null,
                new ItemStack(ModItems.RUBY_GEM),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE));

        // Swords
        addSwordRecipe("steel_sword", ModItems.STEEL_INGOT, ModItems.STEEL_SWORD);
        addSwordRecipe("obsidian_sword", ModItems.OBSIDIAN_SHARD, ModItems.OBSIDIAN_SWORD);
        addSwordRecipe("ruby_sword", ModItems.RUBY_GEM, ModItems.RUBY_SWORD);
        addSwordRecipe("emerald_sword", Items.EMERALD, ModItems.EMERALD_SWORD);

        // Attachments
        GameRegistry.addShapedRecipe(new ResourceLocation(WeaponMod.MODID, "scope_basic"), null, new ItemStack(ModItems.SCOPE_BASIC),
                "III", " G ", " I ", 'I', Items.IRON_INGOT, 'G', net.minecraft.init.Blocks.GLASS_PANE);
        GameRegistry.addShapedRecipe(new ResourceLocation(WeaponMod.MODID, "grip_vertical"), null, new ItemStack(ModItems.GRIP_VERTICAL),
                " I ", " I ", " W ", 'I', Items.IRON_INGOT, 'W', net.minecraft.init.Blocks.WOODEN_BUTTON);
        GameRegistry.addShapedRecipe(new ResourceLocation(WeaponMod.MODID, "stock_light"), null, new ItemStack(ModItems.STOCK_LIGHT),
                "WW ", " I ", "   ", 'W', net.minecraft.init.Blocks.PLANKS, 'I', Items.IRON_INGOT);
        GameRegistry.addShapedRecipe(new ResourceLocation(WeaponMod.MODID, "muzzle_suppressor"), null, new ItemStack(ModItems.MUZZLE_SUPPRESSOR),
                "III", " W ", " I ", 'I', Items.IRON_INGOT, 'W', net.minecraft.init.Blocks.WOOL);

        // Shotgun shell: iron + gunpowder -> 4 shells
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "shotgun_shell"), null,
                new ItemStack(ModItems.SHOTGUN_SHELL, 4),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.IRON_INGOT),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.GUNPOWDER));

        // Sniper bullet: iron + gunpowder + redstone -> 2 bullets
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "sniper_bullet"), null,
                new ItemStack(ModItems.SNIPER_BULLET, 2),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.IRON_INGOT),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.GUNPOWDER),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE));

        // Bullet: iron ingot + gunpowder -> 4 bullets
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "bullet"), null,
                new ItemStack(ModItems.BULLET, 4),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.IRON_INGOT),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.GUNPOWDER));

        // Ammo crate (storage)
        GameRegistry.addShapedRecipe(
                new ResourceLocation(WeaponMod.MODID, "ammo_crate"), null,
                new ItemStack(ModBlocks.AMMO_CRATE),
                "III", "I I", "III",
                'I', Items.IRON_INGOT);

        // Gun bench
        GameRegistry.addShapedRecipe(
                new ResourceLocation(WeaponMod.MODID, "gun_bench"), null,
                new ItemStack(ModBlocks.GUN_BENCH),
                "PPP", "I I", "I I",
                'P', net.minecraft.init.Blocks.PLANKS,
                'I', Items.IRON_INGOT);

        // Dynamic gun recipes from JSON packs
        for (GunDefinition def : GunRegistry.GUNS)
        {
            Item gunItem = ModItems.GUN_ITEMS.get(def.name);
            if (gunItem == null) continue;
            if (def.name.equals("rifle"))
            {
                GameRegistry.addShapedRecipe(
                        new ResourceLocation(WeaponMod.MODID, def.name), null,
                        new ItemStack(gunItem),
                        "III", "IRX", " I ",
                        'I', Items.IRON_INGOT,
                        'R', Items.REDSTONE,
                        'X', Items.STICK);
            }
            else
            {
                GameRegistry.addShapedRecipe(
                        new ResourceLocation(WeaponMod.MODID, def.name), null,
                        new ItemStack(gunItem),
                        "II ", "IRX", " I ",
                        'I', Items.IRON_INGOT,
                        'R', Items.REDSTONE,
                        'X', Items.STICK);
            }
        }
    }

    private static void addSwordRecipe(String name, net.minecraft.item.Item material, net.minecraft.item.Item output)
    {
        GameRegistry.addShapedRecipe(
                new ResourceLocation(WeaponMod.MODID, name),
                null,
                new ItemStack(output),
                "X", "X", "Y",
                'X', material,
                'Y', Items.STICK);
    }
}
