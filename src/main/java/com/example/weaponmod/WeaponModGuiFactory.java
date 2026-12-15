package com.example.weaponmod;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiScreen;
import net.minecraftforge.common.config.ConfigElement;
import net.minecraftforge.common.config.Configuration;
import net.minecraftforge.fml.client.IModGuiFactory;
import net.minecraftforge.fml.client.config.GuiConfig;
import net.minecraftforge.fml.client.config.IConfigElement;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

public class WeaponModGuiFactory implements IModGuiFactory
{
    @Override
    public void initialize(Minecraft minecraftInstance) {}

    @Override
    public boolean hasConfigGui() { return true; }

    @Override
    public GuiScreen createConfigGui(GuiScreen parentScreen)
    {
        Configuration cfg = new Configuration(new File(Minecraft.getMinecraft().mcDataDir, "config/weaponmod.cfg"));
        List<IConfigElement> elements = new ArrayList<>();
        for (String cat : cfg.getCategoryNames())
        {
            elements.add(new ConfigElement(cfg.getCategory(cat)));
        }
        return new GuiConfig(parentScreen, elements, WeaponMod.MODID, false, false, "Weapon Mod Config");
    }

    @Override
    public Set<RuntimeOptionCategoryElement> runtimeGuiCategories() { return null; }
}
